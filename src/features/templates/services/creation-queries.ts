import { and, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeRow,
  scrapeArtifacts,
  scrapes,
  type TemplateCreationIntentRow,
  templateArtifacts,
  templateCreationIntents,
  templates,
} from "~/db/schema";
import { estimateExtractionCredits } from "~/features/billing/catalog";
import { readBillingAccountSummary } from "~/features/billing/services/subscriptions";
import { buildProgressView } from "~/features/scrape/types/progress";
import { ACTIVE_SCRAPE_STATUSES } from "~/features/scrape/types/status";
import { resolveScrapeRetryDecision } from "~/features/scrape/utils/retry-policy";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import { TemplateError } from "~/features/templates/services/errors";
import { deriveExtractionWebsiteName } from "~/features/templates/services/extraction-eligibility";
import type {
  TemplateCreationIntentDetail,
  TemplateCreationIntentSummary,
  TemplateCreationMeta,
} from "~/features/templates/types/creation";

const ACTIVE_INTENT_STATUSES = [
  "awaiting_extraction",
  "ready_to_ingest",
  "ingesting",
  "extraction_failed",
  "ingestion_failed",
] as const;

function deriveStageLabel(intent: TemplateCreationIntentRow, scrape: ScrapeRow | null): string {
  if (intent.status === "completed") return "Draft created";
  if (intent.status === "extraction_failed") return "Extraction failed";
  if (intent.status === "ingestion_failed") return "Draft preparation failed";
  if (intent.status === "ingesting" || intent.status === "ready_to_ingest") {
    return "Preparing template draft";
  }
  if (!scrape) return "Waiting for worker";
  if (scrape.status === "completed") return "Preparing template draft";
  if (scrape.status === "failed") return "Extraction failed";
  return buildProgressView({
    id: scrape.id,
    sourceUrl: scrape.sourceUrl,
    domain: scrape.domain,
    title: scrape.title,
    mode: scrape.mode,
    status: scrape.status,
    metadata: scrape.metadata,
    createdAt: scrape.createdAt.toISOString(),
    updatedAt: scrape.updatedAt.toISOString(),
    crawlScope: null,
    pages: [],
    artifacts: [],
    images: [],
    document: null,
  }).summaryLabel;
}

function toSummary(
  intent: TemplateCreationIntentRow,
  scrape: ScrapeRow | null,
): TemplateCreationIntentSummary {
  const effectiveStatus =
    intent.status === "awaiting_extraction" && scrape?.status === "failed"
      ? "extraction_failed"
      : intent.status === "awaiting_extraction" && scrape?.status === "completed"
        ? "ready_to_ingest"
        : intent.status;

  return {
    id: intent.id,
    source: intent.source,
    templateType: intent.templateType,
    sourceUrl: intent.sourceUrl,
    sourceHostname: intent.sourceHostname,
    scrapeId: intent.scrapeId,
    templateId: intent.templateId,
    status: effectiveStatus,
    scrapeStatus: scrape?.status ?? null,
    stageLabel: deriveStageLabel({ ...intent, status: effectiveStatus }, scrape),
    failureCode:
      effectiveStatus === "extraction_failed"
        ? (intent.failureCode ?? scrape?.metadata.errorDetail ?? "EXTRACTION_FAILED")
        : intent.failureCode,
    failureMessage: intent.failureMessage,
    createdAt: intent.createdAt.toISOString(),
    updatedAt: intent.updatedAt.toISOString(),
    completedAt: intent.completedAt?.toISOString() ?? null,
  };
}

/** Lists non-completed creation operations belonging to this administrator. */
export async function listActiveTemplateCreationIntents(
  db: Database,
  viewer: TemplateViewer,
  limit = 10,
): Promise<TemplateCreationIntentSummary[]> {
  const actor = requireTemplateAdmin(viewer);
  const rows = await db
    .select({
      intent: templateCreationIntents,
      scrape: scrapes,
    })
    .from(templateCreationIntents)
    .leftJoin(scrapes, eq(scrapes.id, templateCreationIntents.scrapeId))
    .where(
      and(
        eq(templateCreationIntents.createdBy, actor.userId),
        inArray(templateCreationIntents.status, [...ACTIVE_INTENT_STATUSES]),
      ),
    )
    .orderBy(desc(templateCreationIntents.updatedAt), desc(templateCreationIntents.id))
    .limit(Math.min(Math.max(1, limit), 25));

  return rows.map(({ intent, scrape }) => toSummary(intent, scrape));
}

/** Loads one intent owned by the requesting administrator with live scrape state. */
export async function getTemplateCreationIntentDetail(
  db: Database,
  viewer: TemplateViewer,
  intentId: string,
): Promise<TemplateCreationIntentDetail> {
  const actor = requireTemplateAdmin(viewer);
  const [row] = await db
    .select({
      intent: templateCreationIntents,
      scrape: scrapes,
      template: templates,
    })
    .from(templateCreationIntents)
    .leftJoin(scrapes, eq(scrapes.id, templateCreationIntents.scrapeId))
    .leftJoin(templates, eq(templates.id, templateCreationIntents.templateId))
    .where(
      and(
        eq(templateCreationIntents.id, intentId),
        eq(templateCreationIntents.createdBy, actor.userId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new TemplateError("NOT_FOUND", "Template creation operation not found.");
  }

  const { intent, scrape, template } = row;
  const summary = toSummary(intent, scrape);

  if (summary.status !== intent.status && summary.status === "extraction_failed") {
    await db
      .update(templateCreationIntents)
      .set({
        status: "extraction_failed",
        failureCode: summary.failureCode,
        failureMessage: "Extraction couldn't be completed.",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(templateCreationIntents.id, intent.id),
          eq(templateCreationIntents.status, "awaiting_extraction"),
        ),
      );
  }

  let screenshotUrl: string | null = null;
  if (template && !template.deletedAt) {
    const [thumb] = await db
      .select({ id: templateArtifacts.id })
      .from(templateArtifacts)
      .where(
        and(
          eq(templateArtifacts.templateId, template.id),
          eq(templateArtifacts.kind, "thumbnail"),
          eq(templateArtifacts.status, "active"),
        ),
      )
      .limit(1);
    if (thumb) {
      screenshotUrl = `/api/templates/${encodeURIComponent(template.slug)}/thumbnail`;
    }
  }
  if (!screenshotUrl && scrape && !scrape.deletedAt && scrape.userId === actor.userId) {
    const [shot] = await db
      .select({ id: scrapeArtifacts.id })
      .from(scrapeArtifacts)
      .where(
        and(
          eq(scrapeArtifacts.scrapeId, scrape.id),
          eq(scrapeArtifacts.userId, actor.userId),
          eq(scrapeArtifacts.kind, "screenshot"),
          eq(scrapeArtifacts.status, "active"),
        ),
      )
      .limit(1);
    if (shot) {
      screenshotUrl = `/api/scrape/${encodeURIComponent(scrape.id)}/artifact/${encodeURIComponent(shot.id)}`;
    }
  }

  let retryAllowed = false;
  let retryHint: string | null = null;
  let retryCreditCost: number | null = null;

  if (summary.status === "extraction_failed" && intent.source === "extract" && scrape) {
    const billing = await readBillingAccountSummary(db, actor.userId);
    const estimate = estimateExtractionCredits({
      mode: intent.templateType === "design_md" ? "design" : "html",
    });
    retryCreditCost = estimate.reservedCredits;
    const activeJobs = await db
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(
        and(eq(scrapes.userId, actor.userId), inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES])),
      );
    const decision = resolveScrapeRetryDecision({
      status: scrape.status,
      errorCode: scrape.metadata.errorDetail ?? null,
      retryAfterExpiresAt: scrape.metadata.retryAfterExpiresAt ?? null,
      activeJobs: activeJobs.length,
      maxActiveJobs: billing.activePeriod.concurrentJobsLimit,
    });
    if (decision.allowed) {
      if (billing.activePeriod.availableCredits < estimate.reservedCredits) {
        retryAllowed = false;
        retryHint = `Insufficient credits: requires ${estimate.reservedCredits} credits (${billing.activePeriod.availableCredits} available).`;
      } else {
        retryAllowed = true;
      }
    } else {
      retryAllowed = false;
      retryHint = decision.message;
    }
  }

  return {
    ...summary,
    websiteName: scrape ? deriveExtractionWebsiteName(scrape) : intent.sourceHostname,
    screenshotUrl,
    templateName: template && !template.deletedAt ? template.name : null,
    templateSlug: template && !template.deletedAt ? template.slug : null,
    scrapeMetadata: scrape
      ? {
          ...(scrape.metadata.activity ? { activity: scrape.metadata.activity } : {}),
          ...(scrape.metadata.failedAtStage
            ? { failedAtStage: scrape.metadata.failedAtStage }
            : {}),
          ...(scrape.metadata.errorDetail ? { errorDetail: scrape.metadata.errorDetail } : {}),
          ...(scrape.metadata.errorMessage ? { errorMessage: scrape.metadata.errorMessage } : {}),
          ...(scrape.metadata.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: scrape.metadata.retryAfterSeconds }
            : {}),
          ...(scrape.metadata.retryAfterExpiresAt
            ? { retryAfterExpiresAt: scrape.metadata.retryAfterExpiresAt }
            : {}),
          ...(scrape.metadata.aiEnrichment ? { aiEnrichment: scrape.metadata.aiEnrichment } : {}),
          ...(scrape.metadata.aiEnrichmentDetail
            ? { aiEnrichmentDetail: scrape.metadata.aiEnrichmentDetail }
            : {}),
        }
      : null,
    retryAllowed,
    retryHint,
    retryCreditCost,
  };
}

/**
 * Returns authoritative extraction cost and account quota information for the
 * Extract from URL form. Never invents unlimited free admin extractions.
 */
export async function getTemplateCreationMeta(
  db: Database,
  viewer: TemplateViewer,
): Promise<TemplateCreationMeta> {
  const actor = requireTemplateAdmin(viewer);
  const summary = await readBillingAccountSummary(db, actor.userId);
  const designEst = estimateExtractionCredits({ mode: "design" });
  const htmlEst = estimateExtractionCredits({ mode: "html" });
  const shared = {
    availableCredits: summary.activePeriod.availableCredits,
    planName: summary.planCatalog.name,
    activeJobs: summary.activeJobsCount,
    concurrentJobsLimit: summary.activePeriod.concurrentJobsLimit,
  };
  return {
    design_md: {
      type: "design_md",
      mode: "design",
      credits: designEst.reservedCredits,
      includesEnrichment: designEst.includesEnrichment,
      ...shared,
    },
    html: {
      type: "html",
      mode: "html",
      credits: htmlEst.reservedCredits,
      includesEnrichment: htmlEst.includesEnrichment,
      ...shared,
    },
  };
}
