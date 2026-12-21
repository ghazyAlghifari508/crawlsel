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
import {
  parseVisualEvidence,
  type ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import {
  DESIGN_ENRICHMENT_LEASE_MS,
  DESIGN_ENRICHMENT_MAX_ATTEMPTS,
} from "~/features/scrape/types/limits";
import { resolveAiConfig } from "~/lib/ai/config";
import { ExtractionError } from "~/lib/errors";
import { type DesignMdEnrichment, type GeneratedDesignMd, generateDesignMd } from "./generate";

export interface RetryDesignSynthesisInput {
  scrapeId: string;
  userId: string;
  now?: Date;
  maxAttempts?: number;
  signal?: AbortSignal;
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

type EnrichmentRetryDecision =
  | { kind: "replay" }
  | { kind: "in-progress" }
  | { kind: "exhausted" }
  | { kind: "missing-evidence" }
  | { kind: "claim" };

function resolveEnrichmentRetry(input: {
  enrichment: "applied" | "unavailable" | undefined;
  hasEvidence: boolean;
  hasDocument: boolean;
  attempts: number;
  maxAttempts?: number;
  leaseActive: boolean;
}): EnrichmentRetryDecision {
  if (!input.hasEvidence) return { kind: "missing-evidence" };
  if (input.enrichment === "applied" && input.hasDocument) return { kind: "replay" };
  if (input.leaseActive) return { kind: "in-progress" };
  const limit = input.maxAttempts ?? DESIGN_ENRICHMENT_MAX_ATTEMPTS;
  if (input.attempts >= limit) return { kind: "exhausted" };
  return { kind: "claim" };
}

type ClaimOutcome =
  | { kind: "done"; result: EnrichmentRetryResult }
  | {
      kind: "claimed";
      token: string;
      scrape: ScrapeRow;
      evidence: ValidatedVisualEvidence;
      existingDocument: ScrapeDocumentRow | null;
    };

async function claimEnrichmentRetry(
  db: Database,
  input: RetryDesignSynthesisInput,
  now: Date,
  maxAttempts: number,
): Promise<ClaimOutcome> {
  return db.transaction(async (tx): Promise<ClaimOutcome> => {
    const [scrape] = await tx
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
    if (!scrape) {
      throw new ExtractionError("INVALID_REQUEST", "Scrape not found.");
    }
    if (scrape.mode !== "design" || scrape.status !== "completed") {
      throw new ExtractionError(
        "INVALID_REQUEST",
        "Only a completed DESIGN.md extraction can retry AI enrichment.",
      );
    }
    const [document] = await tx
      .select()
      .from(scrapeDocuments)
      .where(
        and(eq(scrapeDocuments.scrapeId, input.scrapeId), eq(scrapeDocuments.userId, input.userId)),
      )
      .orderBy(desc(scrapeDocuments.version))
      .limit(1);

    const metadata = scrape.metadata;
    const attempts = metadata.aiEnrichmentAttempts ?? 0;
    const leaseExpiry = metadata.aiEnrichmentLeaseExpiresAt
      ? Date.parse(metadata.aiEnrichmentLeaseExpiresAt)
      : Number.NaN;
    const leaseActive =
      metadata.aiEnrichmentState === "running" &&
      Number.isFinite(leaseExpiry) &&
      leaseExpiry > now.getTime();
    const decision = resolveEnrichmentRetry({
      enrichment: metadata.aiEnrichment,
      hasEvidence: metadata.visualEvidence !== undefined,
      hasDocument: document !== undefined,
      attempts,
      maxAttempts,
      leaseActive,
    });
    if (decision.kind === "missing-evidence") {
      throw new ExtractionError(
        "NO_ANALYZABLE_CONTENT",
        "Stored visual evidence is not available for AI enrichment retry.",
      );
    }
    if (decision.kind === "replay") {
      return { kind: "done", result: { status: "replay", document: document ?? null } };
    }
    if (decision.kind === "in-progress") {
      return { kind: "done", result: { status: "in-progress", document: document ?? null } };
    }
    if (decision.kind === "exhausted") {
      throw new ExtractionError(
        "RETRY_EXHAUSTED",
        "The AI enrichment retry limit has been reached.",
      );
    }
    const evidence = parseVisualEvidence(metadata.visualEvidence);
    if (!evidence || evidence.elements.length === 0) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "Stored visual evidence did not match the validated contract.",
      );
    }
    if (!input.generate && !resolveAiConfig(process.env).configured) {
      return {
        kind: "done",
        result: {
          status: "unavailable",
          document: document ?? null,
          enrichment: {
            status: "unavailable",
            cause: "unconfigured",
            detail: "AI synthesis is not configured.",
          },
        },
      };
    }
    const token = crypto.randomUUID();
    const nextMetadata: ScrapeMetadata = {
      ...metadata,
      aiEnrichmentState: "running",
      aiEnrichmentToken: token,
      aiEnrichmentLeaseExpiresAt: new Date(
        now.getTime() + DESIGN_ENRICHMENT_LEASE_MS,
      ).toISOString(),
      aiEnrichmentAttempts: attempts + 1,
      aiEnrichmentUpdatedAt: now.toISOString(),
    };
    await tx
      .update(scrapes)
      .set({ metadata: nextMetadata, updatedAt: now })
      .where(
        and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
        ),
      );
    return {
      kind: "claimed",
      token,
      scrape: { ...scrape, metadata: nextMetadata },
      evidence,
      existingDocument: document ?? null,
    };
  });
}

async function releaseEnrichmentClaim(
  db: Database,
  scrapeId: string,
  userId: string,
  token: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [scrape] = await tx
      .select()
      .from(scrapes)
      .where(and(eq(scrapes.id, scrapeId), eq(scrapes.userId, userId), isNull(scrapes.deletedAt)))
      .for("update")
      .limit(1);
    if (!scrape || scrape.metadata.aiEnrichmentToken !== token) return;
    const nextMetadata: ScrapeMetadata = {
      ...scrape.metadata,
      aiEnrichmentState: "idle",
      aiEnrichmentUpdatedAt: new Date().toISOString(),
    };
    delete nextMetadata.aiEnrichmentToken;
    delete nextMetadata.aiEnrichmentLeaseExpiresAt;
    await tx
      .update(scrapes)
      .set({ metadata: nextMetadata, updatedAt: new Date() })
      .where(and(eq(scrapes.id, scrapeId), eq(scrapes.userId, userId)));
  });
}

async function runGeneration(
  db: Database,
  input: RetryDesignSynthesisInput,
  claim: Extract<ClaimOutcome, { kind: "claimed" }>,
): Promise<{ generated: GeneratedDesignMd | null; enrichment: DesignMdEnrichment }> {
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
        });
    return { generated, enrichment: generated.enrichment };
  } catch (error) {
    if (
      error instanceof ExtractionError &&
      (error.code === "CAPTURE_FAILED" || error.code === "NO_ANALYZABLE_CONTENT")
    ) {
      await releaseEnrichmentClaim(db, input.scrapeId, input.userId, claim.token).catch(
        () => undefined,
      );
      throw error;
    }
    const cause =
      error instanceof ExtractionError && error.code === "JOB_TIMEOUT" ? "cancelled" : "provider";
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

/**
 * AI-only enrichment retry from stored validated evidence. It never recaptures
 * the website, is bounded to DESIGN_ENRICHMENT_MAX_ATTEMPTS, uses a persisted lease +
 * token for cross-process single-flight, and fences its final write so a stale
 * attempt can never overwrite a newer result.
 */
export async function retryDesignSynthesis(
  db: Database,
  input: RetryDesignSynthesisInput,
): Promise<EnrichmentRetryResult> {
  const now = input.now ?? new Date();
  const maxAttempts = input.maxAttempts ?? DESIGN_ENRICHMENT_MAX_ATTEMPTS;
  const claim = await claimEnrichmentRetry(db, input, now, maxAttempts);
  if (claim.kind === "done") return claim.result;

  const { generated, enrichment } = await runGeneration(db, input, claim);
  const finalEnrichment: DesignMdEnrichment = enrichment;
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
    const latest = async (): Promise<ScrapeDocumentRow | null> => {
      const [row] = await tx
        .select()
        .from(scrapeDocuments)
        .where(
          and(
            eq(scrapeDocuments.scrapeId, input.scrapeId),
            eq(scrapeDocuments.userId, input.userId),
          ),
        )
        .orderBy(desc(scrapeDocuments.version))
        .limit(1);
      return row ?? null;
    };
    if (
      current.metadata.aiEnrichmentToken !== claim.token ||
      current.metadata.aiEnrichmentState !== "running"
    ) {
      return { status: "in-progress", document: await latest() };
    }

    const recordedAttempts =
      finalEnrichment.cause === "unconfigured"
        ? Math.max(0, (claim.scrape.metadata.aiEnrichmentAttempts ?? 1) - 1)
        : (claim.scrape.metadata.aiEnrichmentAttempts ?? 1);
    const nextMetadata: ScrapeMetadata = {
      ...current.metadata,
      aiEnrichment: finalEnrichment.status,
      aiEnrichmentState: "idle",
      aiEnrichmentAttempts: recordedAttempts,
      aiEnrichmentUpdatedAt: finalizedAt.toISOString(),
      ...(generated ? { designModelVersion: generated.model.version } : {}),
    };
    if (finalEnrichment.detail) nextMetadata.aiEnrichmentDetail = finalEnrichment.detail;
    else delete nextMetadata.aiEnrichmentDetail;
    if (finalEnrichment.cause) nextMetadata.aiEnrichmentCause = finalEnrichment.cause;
    else delete nextMetadata.aiEnrichmentCause;
    delete nextMetadata.aiEnrichmentToken;
    delete nextMetadata.aiEnrichmentLeaseExpiresAt;

    let storedDocument = await latest();
    const shouldAppend =
      finalEnrichment.status === "applied" || (storedDocument === null && generated !== null);
    if (shouldAppend && generated) {
      storedDocument = await appendScrapeDocumentVersion(tx, {
        scrapeId: input.scrapeId,
        userId: input.userId,
        designMd: generated.document,
        modelVersion: generated.model.version,
      });
      nextMetadata.designDocumentVersion = storedDocument.version;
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
    return {
      status: finalEnrichment.status,
      document: storedDocument,
      enrichment: finalEnrichment,
    };
  });
}
