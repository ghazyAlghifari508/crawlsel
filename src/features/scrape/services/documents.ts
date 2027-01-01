import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type ScrapeDocumentRow, scrapeDocuments, scrapes } from "~/db/schema";
import { type DesignLanguage, designLanguageSchema } from "~/features/scrape/types/design-language";
import {
  PUBLIC_DESIGN_DOCUMENT_VERSION,
  validatePublicDesignMd,
} from "~/features/scrape/utils/design/public-document";
import { ExtractionError } from "~/lib/errors";
import { type ScrapeJobClaim, scrapeClaimPredicate } from "./jobs/lease";

const MAX_DESIGN_DOCUMENT_BYTES = 2_000_000;

export interface SaveScrapeDocumentInput {
  scrapeId: string;
  userId: string;
  designMd: string;
  modelVersion?: number;
  designLanguage?: DesignLanguage;
  claim?: ScrapeJobClaim;
}

export type AppendScrapeDocumentInput = Omit<SaveScrapeDocumentInput, "claim">;

type DocumentExecutor = Pick<Database, "select" | "insert">;

/**
 * Appends a new immutable document version inside the caller's transaction.
 * The caller owns the owner-scope lock; this only enforces content bounds and
 * monotonic version numbering.
 */
export async function appendScrapeDocumentVersion(
  executor: DocumentExecutor,
  input: AppendScrapeDocumentInput,
): Promise<ScrapeDocumentRow> {
  if (!input.designMd || input.designMd.trim().length === 0) {
    throw new ExtractionError("INVALID_REQUEST", "DESIGN.md document is empty.");
  }
  if (Buffer.byteLength(input.designMd, "utf8") > MAX_DESIGN_DOCUMENT_BYTES) {
    throw new ExtractionError(
      "ARTIFACT_TOO_LARGE",
      "DESIGN.md document exceeds the allowed size limit.",
    );
  }
  const language = input.designLanguage ? designLanguageSchema.parse(input.designLanguage) : null;
  if (language && Buffer.byteLength(JSON.stringify(language), "utf8") > 2_000_000)
    throw new ExtractionError(
      "ARTIFACT_TOO_LARGE",
      "Canonical design representation exceeds the allowed size limit.",
    );
  if (
    input.modelVersion === PUBLIC_DESIGN_DOCUMENT_VERSION &&
    (!language || validatePublicDesignMd(input.designMd, undefined, language).length)
  )
    throw new ExtractionError("STORAGE_FAILED", "Invalid canonical DESIGN.md artifact.");
  const [versionRow] = await executor
    .select({ version: sql<number>`coalesce(max(${scrapeDocuments.version}), 0)` })
    .from(scrapeDocuments)
    .where(eq(scrapeDocuments.scrapeId, input.scrapeId));
  const nextVersion = Number(versionRow?.version ?? 0) + 1;
  const [document] = await executor
    .insert(scrapeDocuments)
    .values({
      scrapeId: input.scrapeId,
      userId: input.userId,
      version: nextVersion,
      designMd: input.designMd,
      modelVersion: input.modelVersion ?? null,
      designLanguage: language,
    })
    .returning();
  if (!document) {
    throw new ExtractionError("STORAGE_FAILED");
  }
  return document;
}

export async function saveScrapeDocument(
  db: Database,
  input: SaveScrapeDocumentInput,
): Promise<ScrapeDocumentRow> {
  if (!input.designMd || input.designMd.trim().length === 0) {
    throw new ExtractionError("INVALID_REQUEST", "DESIGN.md document is empty.");
  }
  if (Buffer.byteLength(input.designMd, "utf8") > MAX_DESIGN_DOCUMENT_BYTES) {
    throw new ExtractionError(
      "ARTIFACT_TOO_LARGE",
      "DESIGN.md document exceeds the allowed size limit.",
    );
  }
  return db.transaction(async (tx) => {
    const ownerFilter = input.claim
      ? scrapeClaimPredicate(input.claim)
      : and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
        );
    if (input.claim && (input.claim.userId !== input.userId || input.claim.id !== input.scrapeId)) {
      throw new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
        failureReason: "lease-lost",
      });
    }
    const [owner] = await tx
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(ownerFilter)
      .for("update")
      .limit(1);
    if (!owner) {
      throw new ExtractionError(
        "STORAGE_FAILED",
        input.claim ? "Job lease is no longer valid." : "Scrape not found.",
        input.claim ? { failureReason: "lease-lost" } : {},
      );
    }
    return appendScrapeDocumentVersion(tx, input);
  });
}
