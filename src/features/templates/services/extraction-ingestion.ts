import { and, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type TemplateCreationIntentRow, templateCreationIntents } from "~/db/schema";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import type { TemplateStorageDeps } from "~/features/templates/services/artifacts";
import { TemplateError } from "~/features/templates/services/errors";
import { inspectOwnedExtractionBundle } from "~/features/templates/services/extraction-bundle";
import {
  type ExtractTemplateInput,
  type ImportFromExtractionInput,
  templateTypeToScrapeMode,
} from "~/features/templates/types/creation";
import { ingestTemplateCreationIntent } from "./creation-intent-ingest";

export { ingestTemplateCreationIntent };

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return url.slice(0, 120);
  }
}

function isUniqueConstraint(error: unknown, constraint: string): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "constraint" in cause &&
    cause.constraint === constraint
  );
}

/**
 * Imports an existing authorized completed extraction into a new private draft.
 * Zero browser launches, zero AI calls, zero extraction credit charges.
 */
export async function createTemplateFromExtraction(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  input: ImportFromExtractionInput,
): Promise<TemplateCreationIntentRow> {
  const actor = requireTemplateAdmin(viewer);

  const [replay] = await deps.db
    .select()
    .from(templateCreationIntents)
    .where(
      and(
        eq(templateCreationIntents.createdBy, actor.userId),
        eq(templateCreationIntents.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);
  if (replay) {
    if (replay.source !== "import" || replay.scrapeId !== input.scrapeId) {
      throw new TemplateError(
        "INVALID_REQUEST",
        "This submission key was already used for a different extraction.",
      );
    }
    return replay.status === "completed"
      ? replay
      : ingestTemplateCreationIntent(deps, replay.id, actor);
  }

  const { preview, bundle } = await inspectOwnedExtractionBundle(
    deps.db,
    deps.store,
    actor.userId,
    input.scrapeId,
  );
  if (!preview.eligible || !bundle) {
    throw new TemplateError(
      "INVALID_STATE",
      preview.ineligibleReason ?? "This extraction cannot be imported.",
    );
  }

  let intent: TemplateCreationIntentRow;
  try {
    const [inserted] = await deps.db
      .insert(templateCreationIntents)
      .values({
        createdBy: actor.userId,
        source: "import",
        templateType: bundle.templateType,
        sourceUrl: bundle.sourceUrl,
        sourceHostname: hostnameOf(bundle.sourceUrl),
        scrapeId: bundle.scrape.id,
        status: "ready_to_ingest",
        rightsConfirmed: true,
        rightsConfirmedAt: new Date(),
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    if (!inserted) throw new TemplateError("STORAGE_FAILED", "Could not start template import.");
    intent = inserted;
  } catch (error) {
    if (isUniqueConstraint(error, "template_creation_intents_creator_idem_unique")) {
      const [concurrent] = await deps.db
        .select()
        .from(templateCreationIntents)
        .where(
          and(
            eq(templateCreationIntents.createdBy, actor.userId),
            eq(templateCreationIntents.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (concurrent) return concurrent;
    }
    throw error;
  }

  return ingestTemplateCreationIntent(deps, intent.id, actor);
}

/**
 * Starts a real extraction through Crawlsel's existing job creation service,
 * queue, billing reservation, and worker. Associates the job with a durable
 * `template_creation_intents` row so completion survives navigation or restart.
 */
export async function startTemplateExtraction(
  db: Database,
  viewer: TemplateViewer,
  input: ExtractTemplateInput,
): Promise<TemplateCreationIntentRow> {
  const actor = requireTemplateAdmin(viewer);

  const [replay] = await db
    .select()
    .from(templateCreationIntents)
    .where(
      and(
        eq(templateCreationIntents.createdBy, actor.userId),
        eq(templateCreationIntents.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);
  if (replay) {
    if (
      replay.source !== "extract" ||
      replay.templateType !== input.type ||
      replay.sourceUrl !== input.url
    ) {
      throw new TemplateError(
        "INVALID_REQUEST",
        "This submission key was already used for a different extraction request.",
      );
    }
    return replay;
  }

  const submitted = await submitScrapeJob({
    db,
    registry: createProductionHandlerRegistry(),
    userId: actor.userId,
    body: {
      url: input.url,
      mode: templateTypeToScrapeMode(input.type),
      settings: input.settings,
    },
    idempotencyKey: `tpl_intent:${input.idempotencyKey}`.slice(0, 100),
  });

  const [existingForJob] = await db
    .select()
    .from(templateCreationIntents)
    .where(
      and(
        eq(templateCreationIntents.scrapeId, submitted.id),
        eq(templateCreationIntents.source, "extract"),
      ),
    )
    .limit(1);
  if (existingForJob && existingForJob.createdBy === actor.userId) return existingForJob;

  try {
    const [inserted] = await db
      .insert(templateCreationIntents)
      .values({
        createdBy: actor.userId,
        source: "extract",
        templateType: input.type,
        sourceUrl: submitted.sourceUrl,
        sourceHostname: hostnameOf(submitted.sourceUrl),
        scrapeId: submitted.id,
        status: submitted.status === "completed" ? "ready_to_ingest" : "awaiting_extraction",
        rightsConfirmed: true,
        rightsConfirmedAt: new Date(),
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    if (!inserted) {
      throw new TemplateError("STORAGE_FAILED", "Could not persist template creation intent.");
    }
    return inserted;
  } catch (error) {
    if (isUniqueConstraint(error, "template_creation_intents_creator_idem_unique")) {
      const [concurrent] = await db
        .select()
        .from(templateCreationIntents)
        .where(
          and(
            eq(templateCreationIntents.createdBy, actor.userId),
            eq(templateCreationIntents.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (concurrent) return concurrent;
    }
    if (isUniqueConstraint(error, "template_creation_intents_extract_scrape_unique")) {
      const [concurrent] = await db
        .select()
        .from(templateCreationIntents)
        .where(
          and(
            eq(templateCreationIntents.scrapeId, submitted.id),
            eq(templateCreationIntents.source, "extract"),
          ),
        )
        .limit(1);
      if (concurrent && concurrent.createdBy === actor.userId) return concurrent;
    }
    throw error;
  }
}

/** Retries draft preparation without repeating extraction or charging credits. */
export async function retryTemplateIngestionIntent(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  intentId: string,
): Promise<TemplateCreationIntentRow> {
  const actor = requireTemplateAdmin(viewer);
  const [intent] = await deps.db
    .select()
    .from(templateCreationIntents)
    .where(
      and(
        eq(templateCreationIntents.id, intentId),
        eq(templateCreationIntents.createdBy, actor.userId),
      ),
    )
    .limit(1);
  if (!intent) throw new TemplateError("NOT_FOUND", "Template creation operation not found.");
  if (intent.status === "completed") return intent;
  if (intent.status === "awaiting_extraction" || intent.status === "extraction_failed") {
    throw new TemplateError(
      "INVALID_STATE",
      "The extraction has not completed yet, so draft creation cannot be retried.",
    );
  }
  return ingestTemplateCreationIntent(deps, intent.id, actor);
}

/** Retries a failed extraction using Crawlsel's existing retry & credit policy. */
export async function retryTemplateExtractionIntent(
  db: Database,
  viewer: TemplateViewer,
  intentId: string,
): Promise<TemplateCreationIntentRow> {
  const actor = requireTemplateAdmin(viewer);
  const [intent] = await db
    .select()
    .from(templateCreationIntents)
    .where(
      and(
        eq(templateCreationIntents.id, intentId),
        eq(templateCreationIntents.createdBy, actor.userId),
      ),
    )
    .limit(1);
  if (!intent) throw new TemplateError("NOT_FOUND", "Template creation operation not found.");
  if (intent.source !== "extract" || !intent.scrapeId || intent.status !== "extraction_failed") {
    throw new TemplateError("INVALID_STATE", "Only failed URL extractions can be retried.");
  }

  await retryScrapeJob(db, { scrapeId: intent.scrapeId, userId: actor.userId });
  const [updated] = await db
    .update(templateCreationIntents)
    .set({
      status: "awaiting_extraction",
      failureCode: null,
      failureMessage: null,
      updatedAt: new Date(),
    })
    .where(eq(templateCreationIntents.id, intent.id))
    .returning();
  return updated ?? intent;
}
