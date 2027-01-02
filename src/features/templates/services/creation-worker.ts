import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { scrapes, templateCreationIntents } from "~/db/schema";
import { isAdminIdentity } from "~/features/admin/auth.server";
import type { TemplateStorageDeps } from "~/features/templates/services/artifacts";
import { ingestTemplateCreationIntent } from "~/features/templates/services/extraction-ingestion";
import { scrapeModeToTemplateType } from "~/features/templates/types/creation";
import type { TemplateType } from "~/features/templates/types/template";
import { createLogger } from "~/lib/logger";

const logger = createLogger({ bindings: { area: "template-creation-worker" } });

/** Records that the initiating account lost administrator permission. */
async function failAdminRequired(deps: TemplateStorageDeps, intentId: string): Promise<void> {
  await deps.db
    .update(templateCreationIntents)
    .set({
      status: "ingestion_failed",
      failureCode: "ADMIN_REQUIRED",
      failureMessage: "The initiating account no longer has administrator permission.",
      updatedAt: new Date(),
    })
    .where(eq(templateCreationIntents.id, intentId));
}

/**
 * Worker hook invoked after an extraction job settles. Acts only when an
 * `extract` creation intent exists for that job; never alters ordinary scrapes.
 */
export async function processTemplateCreationForScrape(
  deps: TemplateStorageDeps,
  scrapeId: string,
  env: { ADMIN_EMAILS: string },
): Promise<void> {
  const [intent] = await deps.db
    .select()
    .from(templateCreationIntents)
    .where(
      and(
        eq(templateCreationIntents.scrapeId, scrapeId),
        eq(templateCreationIntents.source, "extract"),
      ),
    )
    .limit(1);
  if (!intent || intent.status === "completed") return;

  const [scrape] = await deps.db
    .select({
      status: scrapes.status,
      mode: scrapes.mode,
      metadata: scrapes.metadata,
      deletedAt: scrapes.deletedAt,
    })
    .from(scrapes)
    .where(eq(scrapes.id, scrapeId))
    .limit(1);
  if (!scrape || scrape.deletedAt) {
    await deps.db
      .update(templateCreationIntents)
      .set({
        status: "extraction_failed",
        failureCode: "EXTRACTION_MISSING",
        failureMessage: "The associated extraction job is no longer available.",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(templateCreationIntents.id, intent.id),
          eq(templateCreationIntents.status, "awaiting_extraction"),
        ),
      );
    return;
  }

  if (scrape.status === "failed") {
    await deps.db
      .update(templateCreationIntents)
      .set({
        status: "extraction_failed",
        failureCode: scrape.metadata.errorDetail ?? "EXTRACTION_FAILED",
        failureMessage: "Extraction couldn't be completed.",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(templateCreationIntents.id, intent.id),
          eq(templateCreationIntents.status, "awaiting_extraction"),
        ),
      );
    return;
  }

  if (scrape.status !== "completed") return;
  const expectedType: TemplateType | null = scrapeModeToTemplateType(scrape.mode);
  if (expectedType !== intent.templateType || !intent.createdBy) return;

  const stillAdmin = await isAdminIdentity(deps.db, intent.createdBy, env);
  if (!stillAdmin) {
    await failAdminRequired(deps, intent.id);
    return;
  }

  await ingestTemplateCreationIntent(deps, intent.id, null);
}

/**
 * Worker maintenance sweep recovering intents left awaiting completion, ready
 * to ingest, or holding expired ingestion leases after restarts or crashes.
 */
export async function reconcileTemplateCreationIntents(
  deps: TemplateStorageDeps,
  env: { ADMIN_EMAILS: string },
  limit = 10,
): Promise<{ processed: number }> {
  const now = new Date();
  const candidates = await deps.db
    .select({
      id: templateCreationIntents.id,
      scrapeId: templateCreationIntents.scrapeId,
      source: templateCreationIntents.source,
      createdBy: templateCreationIntents.createdBy,
    })
    .from(templateCreationIntents)
    .leftJoin(scrapes, eq(scrapes.id, templateCreationIntents.scrapeId))
    .where(
      or(
        and(
          eq(templateCreationIntents.status, "awaiting_extraction"),
          inArray(scrapes.status, ["completed", "failed"]),
        ),
        and(eq(templateCreationIntents.status, "awaiting_extraction"), isNull(scrapes.id)),
        eq(templateCreationIntents.status, "ready_to_ingest"),
        and(
          eq(templateCreationIntents.status, "ingesting"),
          lte(templateCreationIntents.ingestionLeaseExpiresAt, now),
        ),
      ),
    )
    .orderBy(asc(templateCreationIntents.createdAt))
    .limit(limit);

  let processed = 0;
  for (const row of candidates) {
    try {
      if (row.source === "extract" && row.scrapeId) {
        await processTemplateCreationForScrape(deps, row.scrapeId, env);
      } else if (!row.createdBy || !(await isAdminIdentity(deps.db, row.createdBy, env))) {
        // A demoted or removed account must never resume draft creation.
        await failAdminRequired(deps, row.id);
      } else {
        await ingestTemplateCreationIntent(deps, row.id, null);
      }
      processed += 1;
    } catch (error) {
      logger.warn("templates.creation_reconcile_failed", {
        intentId: row.id,
        reason: error instanceof Error ? error.message.slice(0, 120) : "unknown",
      });
    }
  }
  return { processed };
}
