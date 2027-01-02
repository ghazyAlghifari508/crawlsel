import { randomUUID } from "node:crypto";
import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type TemplateCreationIntentRow, templateCreationIntents, templates } from "~/db/schema";
import type { TemplateViewer } from "~/features/templates/services/access";
import { createTemplateDraft } from "~/features/templates/services/admin";
import type { TemplateStorageDeps } from "~/features/templates/services/artifacts";
import { TemplateError } from "~/features/templates/services/errors";
import {
  inspectOwnedExtractionBundle,
  type VerifiedExtractionBundle,
} from "~/features/templates/services/extraction-bundle";
import { ingestTemplateResource } from "~/features/templates/services/ingestion";
import { slugifyTemplateName } from "~/features/templates/types/slug";
import { TEMPLATE_LIMITS } from "~/features/templates/types/template";
import { ExtractionError } from "~/lib/errors";
import { createLogger } from "~/lib/logger";

const logger = createLogger({ bindings: { area: "template-creation" } });
const INGESTION_LEASE_MS = 2 * 60 * 1000;
const MAX_SLUG_ATTEMPTS = 5;

function safeFailureMessage(error: unknown, fallback: string): { code: string; message: string } {
  if (error instanceof TemplateError) {
    return { code: error.code, message: error.message.slice(0, 240) };
  }
  if (error instanceof ExtractionError) {
    return { code: error.code, message: error.message.slice(0, 240) };
  }
  return { code: "INGESTION_FAILED", message: fallback };
}

async function createOrReuseDraft(
  deps: TemplateStorageDeps,
  actor: Extract<TemplateViewer, { kind: "admin" }>,
  intent: TemplateCreationIntentRow,
  bundle: VerifiedExtractionBundle,
): Promise<string> {
  if (intent.templateId) {
    const [existing] = await deps.db
      .select({ id: templates.id, deletedAt: templates.deletedAt })
      .from(templates)
      .where(eq(templates.id, intent.templateId))
      .limit(1);
    if (existing && !existing.deletedAt) return existing.id;
  }

  const baseName =
    bundle.websiteName.trim().slice(0, TEMPLATE_LIMITS.nameChars) || bundle.scrape.domain;
  const baseSlug =
    slugifyTemplateName(baseName) || slugifyTemplateName(bundle.scrape.domain) || "template";

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const suffix = attempt === 0 ? "" : `-${randomUUID().slice(0, 6)}`;
    const maxBase = TEMPLATE_LIMITS.slugChars - suffix.length;
    const candidateSlug = `${baseSlug.slice(0, maxBase).replace(/-+$/g, "") || "template"}${suffix}`;
    try {
      const created = await createTemplateDraft(deps.db, actor, {
        type: bundle.templateType,
        name: baseName,
        slug: candidateSlug,
        originalUrl: bundle.sourceUrl,
        sourceScrapeId: bundle.scrape.id,
        redistribution: "unverified",
        tags: [],
      });
      await deps.db
        .update(templateCreationIntents)
        .set({ templateId: created.id, updatedAt: new Date() })
        .where(eq(templateCreationIntents.id, intent.id));
      return created.id;
    } catch (error) {
      if (error instanceof TemplateError && error.code === "SLUG_TAKEN") continue;
      throw error;
    }
  }
  throw new TemplateError("SLUG_TAKEN", "Could not allocate a unique template address.");
}

async function claimIntentForIngestion(
  db: Database,
  intentId: string,
  now: Date,
): Promise<{ row: TemplateCreationIntentRow; token: string } | null> {
  const token = randomUUID();
  const leaseUntil = new Date(now.getTime() + INGESTION_LEASE_MS);
  const rows = await db
    .update(templateCreationIntents)
    .set({
      status: "ingesting",
      ingestionToken: token,
      ingestionLeaseExpiresAt: leaseUntil,
      ingestionAttempts: sql`${templateCreationIntents.ingestionAttempts} + 1`,
      failureCode: null,
      failureMessage: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(templateCreationIntents.id, intentId),
        or(
          inArray(templateCreationIntents.status, [
            "awaiting_extraction",
            "ready_to_ingest",
            "ingestion_failed",
          ]),
          and(
            eq(templateCreationIntents.status, "ingesting"),
            lte(templateCreationIntents.ingestionLeaseExpiresAt, now),
          ),
        ),
      ),
    )
    .returning();
  const claimed = rows[0];
  return claimed ? { row: claimed, token } : null;
}

async function failIngestion(
  db: Database,
  intentId: string,
  token: string,
  code: string,
  message: string,
): Promise<void> {
  await db
    .update(templateCreationIntents)
    .set({
      status: "ingestion_failed",
      ingestionToken: null,
      ingestionLeaseExpiresAt: null,
      failureCode: code,
      failureMessage: message,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(templateCreationIntents.id, intentId),
        eq(templateCreationIntents.ingestionToken, token),
      ),
    );
}

/**
 * Durably ingests an extraction referenced by `intentId` into a private,
 * template-owned draft. Copies bytes into `templates/{templateId}/...` so the
 * template lifetime is independent of extraction retention. Safe to retry and
 * fenced by `ingestionToken` so duplicate completion events never duplicate drafts.
 */
export async function ingestTemplateCreationIntent(
  deps: TemplateStorageDeps,
  intentId: string,
  adminViewer: Extract<TemplateViewer, { kind: "admin" }> | null,
): Promise<TemplateCreationIntentRow> {
  const [existing] = await deps.db
    .select()
    .from(templateCreationIntents)
    .where(eq(templateCreationIntents.id, intentId))
    .limit(1);
  if (!existing) throw new TemplateError("NOT_FOUND", "Template creation operation not found.");
  if (existing.status === "completed" && existing.templateId) return existing;

  const ownerId = existing.createdBy;
  if (!ownerId || !existing.scrapeId) {
    throw new TemplateError(
      "INVALID_STATE",
      "This creation operation is missing its source extraction.",
    );
  }
  const actor: Extract<TemplateViewer, { kind: "admin" }> = adminViewer ?? {
    kind: "admin",
    userId: ownerId,
    email: "",
  };

  const claimed = await claimIntentForIngestion(deps.db, intentId, new Date());
  if (!claimed) {
    const [latest] = await deps.db
      .select()
      .from(templateCreationIntents)
      .where(eq(templateCreationIntents.id, intentId))
      .limit(1);
    if (!latest) throw new TemplateError("NOT_FOUND", "Template creation operation not found.");
    return latest;
  }

  try {
    const { preview, bundle } = await inspectOwnedExtractionBundle(
      deps.db,
      deps.store,
      ownerId,
      existing.scrapeId,
    );
    if (!preview.eligible || !bundle) {
      await failIngestion(
        deps.db,
        intentId,
        claimed.token,
        "EXTRACTION_INELIGIBLE",
        preview.ineligibleReason ?? "The extraction artifacts could not be verified.",
      );
      const [failed] = await deps.db
        .select()
        .from(templateCreationIntents)
        .where(eq(templateCreationIntents.id, intentId))
        .limit(1);
      return failed ?? claimed.row;
    }

    const templateId = await createOrReuseDraft(deps, actor, claimed.row, bundle);

    if (bundle.templateType === "html") {
      await ingestTemplateResource(deps, actor, templateId, {
        kind: "html_source",
        contentType: "text/html",
        body: bundle.sourceBytes,
        ...(bundle.previewBytes ? { previewBody: bundle.previewBytes } : {}),
      });
    } else {
      await ingestTemplateResource(deps, actor, templateId, {
        kind: "design_md",
        contentType: "text/markdown",
        body: bundle.sourceBytes,
        origin: "extraction",
        sourceUrl: bundle.sourceUrl,
        capturedAt: bundle.scrape.metadata.capturedAt ?? bundle.scrape.updatedAt.toISOString(),
        ...(bundle.canonicalLanguage ? { canonicalLanguage: bundle.canonicalLanguage } : {}),
      });
    }

    if (bundle.screenshot) {
      try {
        await ingestTemplateResource(deps, actor, templateId, {
          kind: "thumbnail",
          contentType: bundle.screenshot.contentType,
          body: bundle.screenshot.body,
          alt: `${bundle.websiteName} screenshot`.slice(0, 200),
        });
      } catch (error) {
        logger.warn("templates.creation_screenshot_copy_failed", {
          intentId,
          templateId,
          reason: error instanceof Error ? error.message.slice(0, 120) : "unknown",
        });
      }
    }

    const finishedAt = new Date();
    const [completed] = await deps.db
      .update(templateCreationIntents)
      .set({
        templateId,
        status: "completed",
        ingestionToken: null,
        ingestionLeaseExpiresAt: null,
        failureCode: null,
        failureMessage: null,
        completedAt: finishedAt,
        updatedAt: finishedAt,
      })
      .where(
        and(
          eq(templateCreationIntents.id, intentId),
          eq(templateCreationIntents.ingestionToken, claimed.token),
        ),
      )
      .returning();
    if (completed) return completed;
    const [latest] = await deps.db
      .select()
      .from(templateCreationIntents)
      .where(eq(templateCreationIntents.id, intentId))
      .limit(1);
    return latest ?? claimed.row;
  } catch (error) {
    const failure = safeFailureMessage(
      error,
      "The template draft could not be prepared from the extraction artifacts.",
    );
    await failIngestion(deps.db, intentId, claimed.token, failure.code, failure.message);
    const [failed] = await deps.db
      .select()
      .from(templateCreationIntents)
      .where(eq(templateCreationIntents.id, intentId))
      .limit(1);
    return failed ?? claimed.row;
  }
}
