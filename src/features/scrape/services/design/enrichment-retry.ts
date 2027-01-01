import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeDocumentRow,
  type ScrapeMetadata,
  type ScrapeRow,
  scrapeDocuments,
  scrapes,
} from "~/db/schema";
import { appendScrapeDocumentVersion } from "~/features/scrape/services/documents";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import { DESIGN_ENRICHMENT_MAX_ATTEMPTS } from "~/features/scrape/types/limits";
import { resolveAiConfig } from "~/lib/ai/config";
import { ExtractionError } from "~/lib/errors";
import type { Logger } from "~/lib/logger";
import {
  claimEnrichmentRetry,
  type EnrichmentClaim,
  releaseEnrichmentClaim,
} from "./enrichment-claim";
import { type DesignMdEnrichment, type GeneratedDesignMd, generateDesignMd } from "./generate";

export interface RetryDesignSynthesisInput {
  scrapeId: string;
  userId: string;
  now?: Date;
  maxAttempts?: number;
  signal?: AbortSignal;
  logger?: Logger;
  /** Test seam: replaces the real deterministic + AI generation step. */
  generate?: (input: {
    evidence: ValidatedVisualEvidence;
    scrape: ScrapeRow;
    signal?: AbortSignal;
  }) => Promise<GeneratedDesignMd>;
}

type EnrichmentRetryStatus = "applied" | "unavailable" | "replay" | "in-progress";

export interface EnrichmentRetryResult {
  status: EnrichmentRetryStatus;
  document: ScrapeDocumentRow | null;
  enrichment?: DesignMdEnrichment;
}

type Claimed = Extract<EnrichmentClaim, { kind: "claimed" }>;

async function runGeneration(
  db: Database,
  input: RetryDesignSynthesisInput,
  claim: Claimed,
): Promise<{ generated: GeneratedDesignMd | null; enrichment: DesignMdEnrichment }> {
  const logger = input.logger;
  try {
    const generated = input.generate
      ? await input.generate({
          evidence: claim.evidence,
          scrape: claim.scrape,
          ...(input.signal ? { signal: input.signal } : {}),
        })
      : await generateDesignMd(claim.evidence, {
          ...(claim.scrape.title ? { title: claim.scrape.title } : {}),
          ...(input.signal ? { signal: input.signal } : {}),
          ...(logger
            ? {
                log: (message, context) =>
                  logger.info(message, { scrapeId: input.scrapeId, ...context }),
              }
            : {}),
        });
    return { generated, enrichment: generated.enrichment };
  } catch (error) {
    if (
      error instanceof ExtractionError &&
      (error.code === "CAPTURE_FAILED" || error.code === "NO_ANALYZABLE_CONTENT")
    ) {
      await releaseEnrichmentClaim(db, { ...input, token: claim.token }).catch(() => undefined);
      throw error;
    }
    const cause =
      error instanceof ExtractionError && error.code === "JOB_TIMEOUT" ? "cancelled" : "provider";
    if (cause === "provider")
      logger?.error("enrichment retry generation failed", { scrapeId: input.scrapeId, error });
    return {
      generated: null,
      enrichment: {
        status: "unavailable",
        cause,
        detail:
          cause === "cancelled"
            ? "AI synthesis was cancelled."
            : "The AI enrichment could not be completed.",
      },
    };
  }
}

// Writes the outcome only while this attempt still owns the lease. A failed
// attempt never replaces a stored document.
async function persistOutcome(
  db: Database,
  input: RetryDesignSynthesisInput,
  claim: Claimed,
  generated: GeneratedDesignMd | null,
  enrichment: DesignMdEnrichment,
): Promise<EnrichmentRetryResult> {
  const finalizedAt = new Date();
  return db.transaction(async (tx): Promise<EnrichmentRetryResult> => {
    const [current] = await tx
      .select()
      .from(scrapes)
      .where(
        and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
        ),
      )
      .for("update")
      .limit(1);
    if (!current) {
      throw new ExtractionError("INVALID_REQUEST", "Scrape not found.");
    }
    const [stored] = await tx
      .select()
      .from(scrapeDocuments)
      .where(
        and(eq(scrapeDocuments.scrapeId, input.scrapeId), eq(scrapeDocuments.userId, input.userId)),
      )
      .orderBy(desc(scrapeDocuments.version))
      .limit(1);
    let document: ScrapeDocumentRow | null = stored ?? null;
    if (
      current.metadata.aiEnrichmentToken !== claim.token ||
      current.metadata.aiEnrichmentState !== "running"
    ) {
      return { status: "in-progress", document };
    }

    const nextMetadata: ScrapeMetadata = {
      ...current.metadata,
      aiEnrichment: enrichment.status,
      aiEnrichmentState: "idle",
      aiEnrichmentAttempts:
        enrichment.cause === "unconfigured"
          ? Math.max(0, (claim.scrape.metadata.aiEnrichmentAttempts ?? 1) - 1)
          : (claim.scrape.metadata.aiEnrichmentAttempts ?? 1),
      aiEnrichmentUpdatedAt: finalizedAt.toISOString(),
    };
    if (enrichment.detail) nextMetadata.aiEnrichmentDetail = enrichment.detail;
    else delete nextMetadata.aiEnrichmentDetail;
    if (enrichment.cause) nextMetadata.aiEnrichmentCause = enrichment.cause;
    else delete nextMetadata.aiEnrichmentCause;
    delete nextMetadata.aiEnrichmentToken;
    delete nextMetadata.aiEnrichmentLeaseExpiresAt;

    if (generated && (enrichment.status === "applied" || document === null)) {
      document = await appendScrapeDocumentVersion(tx, {
        scrapeId: input.scrapeId,
        userId: input.userId,
        designMd: generated.document,
        modelVersion: generated.documentModelVersion,
        designLanguage: generated.model.language,
      });
      nextMetadata.designDocumentVersion = document.version;
      nextMetadata.designModelVersion = generated.documentModelVersion;
    }
    await tx
      .update(scrapes)
      .set({ metadata: nextMetadata, updatedAt: finalizedAt })
      .where(
        and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
        ),
      );
    return { status: enrichment.status, document, enrichment };
  });
}

/**
 * AI-only enrichment retry from stored validated evidence. It never recaptures
 * the website, is bounded to DESIGN_ENRICHMENT_MAX_ATTEMPTS, uses a persisted
 * lease and token for cross-process single-flight, and fences its final write
 * so a stale attempt can never overwrite a newer result.
 */
export async function retryDesignSynthesis(
  db: Database,
  input: RetryDesignSynthesisInput,
): Promise<EnrichmentRetryResult> {
  const claim = await claimEnrichmentRetry(db, {
    scrapeId: input.scrapeId,
    userId: input.userId,
    now: input.now ?? new Date(),
    maxAttempts: input.maxAttempts ?? DESIGN_ENRICHMENT_MAX_ATTEMPTS,
    configured: input.generate !== undefined || resolveAiConfig(process.env).configured,
  });
  if (claim.kind === "unconfigured")
    return {
      status: "unavailable",
      document: claim.document,
      enrichment: {
        status: "unavailable",
        cause: "unconfigured",
        detail: "AI synthesis is not configured.",
      },
    };
  if (claim.kind !== "claimed") return { status: claim.kind, document: claim.document };

  const { generated, enrichment } = await runGeneration(db, input, claim);
  try {
    const result = await persistOutcome(db, input, claim, generated, enrichment);
    input.logger?.info("enrichment retry finished", {
      scrapeId: input.scrapeId,
      status: result.status,
      classification: enrichment.cause ?? "applied",
      documentVersion: result.document?.version,
    });
    return result;
  } catch (error) {
    if (error instanceof ExtractionError && error.code === "INVALID_REQUEST") throw error;
    input.logger?.error("enrichment artifact persistence failed", {
      scrapeId: input.scrapeId,
      classification: "persistence",
      error,
    });
    await releaseEnrichmentClaim(db, { ...input, token: claim.token }).catch(() => undefined);
    throw new ExtractionError("STORAGE_FAILED");
  }
}
