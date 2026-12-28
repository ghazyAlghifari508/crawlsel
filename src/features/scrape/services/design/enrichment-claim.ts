import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeDocumentRow,
  type ScrapeMetadata,
  type ScrapeRow,
  scrapeDocuments,
  scrapes,
} from "~/db/schema";
import {
  parseVisualEvidence,
  type ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import { DESIGN_ENRICHMENT_LEASE_MS } from "~/features/scrape/types/limits";
import { ExtractionError } from "~/lib/errors";

// Single-flight claim for AI-only enrichment retries: one persisted lease and
// token per scrape, taken under a row lock so it holds across processes.

export interface EnrichmentClaimInput {
  scrapeId: string;
  userId: string;
  now: Date;
  maxAttempts: number;
  /** False when no provider is configured; no attempt is consumed then. */
  configured: boolean;
}

export type EnrichmentClaim =
  | { kind: "replay" | "in-progress" | "unconfigured"; document: ScrapeDocumentRow | null }
  | {
      kind: "claimed";
      token: string;
      scrape: ScrapeRow;
      evidence: ValidatedVisualEvidence;
    };

export async function claimEnrichmentRetry(
  db: Database,
  input: EnrichmentClaimInput,
): Promise<EnrichmentClaim> {
  return db.transaction(async (tx): Promise<EnrichmentClaim> => {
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
    if (metadata.visualEvidence === undefined) {
      throw new ExtractionError(
        "NO_ANALYZABLE_CONTENT",
        "Stored visual evidence is not available for AI enrichment retry.",
      );
    }
    if (metadata.aiEnrichment === "applied" && document) return { kind: "replay", document };
    const leaseExpiry = metadata.aiEnrichmentLeaseExpiresAt
      ? Date.parse(metadata.aiEnrichmentLeaseExpiresAt)
      : Number.NaN;
    if (
      metadata.aiEnrichmentState === "running" &&
      Number.isFinite(leaseExpiry) &&
      leaseExpiry > input.now.getTime()
    )
      return { kind: "in-progress", document: document ?? null };
    const attempts = metadata.aiEnrichmentAttempts ?? 0;
    if (attempts >= input.maxAttempts) {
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
    if (!input.configured) return { kind: "unconfigured", document: document ?? null };
    const token = crypto.randomUUID();
    const nextMetadata: ScrapeMetadata = {
      ...metadata,
      aiEnrichmentState: "running",
      aiEnrichmentToken: token,
      aiEnrichmentLeaseExpiresAt: new Date(
        input.now.getTime() + DESIGN_ENRICHMENT_LEASE_MS,
      ).toISOString(),
      aiEnrichmentAttempts: attempts + 1,
      aiEnrichmentUpdatedAt: input.now.toISOString(),
    };
    await tx
      .update(scrapes)
      .set({ metadata: nextMetadata, updatedAt: input.now })
      .where(
        and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
        ),
      );
    return { kind: "claimed", token, scrape: { ...scrape, metadata: nextMetadata }, evidence };
  });
}

/** Frees the lease without recording an outcome, if this token still owns it. */
export async function releaseEnrichmentClaim(
  db: Database,
  input: { scrapeId: string; userId: string; token: string },
): Promise<void> {
  await db.transaction(async (tx) => {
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
    if (!scrape || scrape.metadata.aiEnrichmentToken !== input.token) return;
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
      .where(and(eq(scrapes.id, input.scrapeId), eq(scrapes.userId, input.userId)));
  });
}
