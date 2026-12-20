import { and, asc, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type InsertScrapeImageRow,
  type ScrapeImageRow,
  scrapeArtifacts,
  scrapeImages,
  scrapes,
} from "~/db/schema";
import { deleteArtifact, writeArtifact } from "~/features/scrape/services/artifacts/service";
import { type ScrapeJobClaim, scrapeClaimPredicate } from "~/features/scrape/services/jobs/lease";
import type { DiscoveredImage } from "~/features/scrape/utils/images/candidates";
import { imageFormatForMime } from "~/features/scrape/utils/images/candidates";
import { ExtractionError } from "~/lib/errors";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

export interface ImageResultRow {
  url: string;
  artifactId: string | null;
  failureCode: string | null;
  httpStatus: number | null;
  status: ScrapeImageRow["status"];
}

interface VerifiedImageAsset {
  body: Buffer;
  contentType: string;
  status: number;
  mimeType: string;
  sha256: string;
}

function leaseLost(): ExtractionError {
  return new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
    failureReason: "lease-lost",
  });
}

function resultRow(row: ScrapeImageRow): ImageResultRow {
  return {
    url: row.url,
    artifactId: row.status === "completed" && row.artifactId ? row.artifactId : null,
    failureCode: row.failureCode,
    httpStatus: row.httpStatus,
    status: row.status,
  };
}

/**
 * Loads durable image outcomes for one owner-scoped scrape. Rows whose
 * artifact is no longer active are treated as unsaved so a retry can re-fetch
 * them instead of trusting a dangling reference.
 */
export async function loadImageResultRows(
  db: Database,
  input: { userId: string; scrapeId: string },
): Promise<ImageResultRow[]> {
  const rows = await db
    .select({
      url: scrapeImages.url,
      status: scrapeImages.status,
      artifactId: scrapeImages.artifactId,
      failureCode: scrapeImages.failureCode,
      httpStatus: scrapeImages.httpStatus,
      artifactStatus: scrapeArtifacts.status,
    })
    .from(scrapeImages)
    .leftJoin(
      scrapeArtifacts,
      and(
        eq(scrapeImages.artifactId, scrapeArtifacts.id),
        eq(scrapeArtifacts.userId, scrapeImages.userId),
        eq(scrapeArtifacts.scrapeId, scrapeImages.scrapeId),
      ),
    )
    .where(and(eq(scrapeImages.userId, input.userId), eq(scrapeImages.scrapeId, input.scrapeId)))
    .orderBy(asc(scrapeImages.url));
  return rows.map((row) => ({
    url: row.url,
    artifactId:
      row.status === "completed" && row.artifactId && row.artifactStatus === "active"
        ? row.artifactId
        : null,
    failureCode: row.failureCode,
    httpStatus: row.httpStatus,
    status: row.status,
  }));
}

async function upsertImageRow(
  db: Database,
  claim: ScrapeJobClaim,
  values: Omit<InsertScrapeImageRow, "id" | "scrapeId" | "userId" | "createdAt" | "updatedAt">,
): Promise<ScrapeImageRow> {
  return db.transaction(async (tx) => {
    const [lease] = await tx
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(scrapeClaimPredicate(claim))
      .for("update")
      .limit(1);
    if (!lease) throw leaseLost();
    const rowValues: InsertScrapeImageRow = {
      ...values,
      userId: claim.userId,
      scrapeId: claim.id,
    };
    const [saved] = await tx
      .insert(scrapeImages)
      .values(rowValues)
      .onConflictDoUpdate({
        target: [scrapeImages.userId, scrapeImages.scrapeId, scrapeImages.url],
        set: {
          artifactId: values.artifactId ?? null,
          failureCode: values.failureCode ?? null,
          httpStatus: values.httpStatus ?? null,
          format: values.format ?? null,
          width: values.width ?? null,
          height: values.height ?? null,
          classification: values.classification ?? null,
          evidence: values.evidence,
          status: values.status ?? "queued",
          error: values.error ?? null,
        },
      })
      .returning();
    if (!saved) {
      throw new ExtractionError("STORAGE_FAILED", "Image metadata could not be persisted.");
    }
    return saved;
  });
}

async function findReusableImageArtifact(
  db: Database,
  input: { userId: string; scrapeId: string; sha256: string },
): Promise<string | null> {
  const [existing] = await db
    .select({ id: scrapeArtifacts.id })
    .from(scrapeArtifacts)
    .where(
      and(
        eq(scrapeArtifacts.userId, input.userId),
        eq(scrapeArtifacts.scrapeId, input.scrapeId),
        eq(scrapeArtifacts.kind, "image"),
        eq(scrapeArtifacts.sha256, input.sha256),
        eq(scrapeArtifacts.status, "active"),
      ),
    )
    .limit(1);
  return existing?.id ?? null;
}

interface PersistImageInput {
  claim: ScrapeJobClaim;
  image: DiscoveredImage;
  pageUrl: string;
}

export interface PersistVerifiedImageInput extends PersistImageInput {
  asset: VerifiedImageAsset;
}

/**
 * Stores verified image bytes through the fenced artifact service and links
 * the owner-scoped scrape_images row. Identical bytes in the same scrape reuse
 * the existing active artifact; a row failure removes a newly written object
 * so metadata and artifacts stay consistent.
 */
export async function persistVerifiedImage(
  db: Database,
  store: ArtifactStore,
  input: PersistVerifiedImageInput,
): Promise<ImageResultRow> {
  const format = imageFormatForMime(input.asset.mimeType);
  if (!format) {
    throw new ExtractionError("ARTIFACT_INVALID", "Image format is not supported.");
  }
  let artifactId = await findReusableImageArtifact(db, {
    userId: input.claim.userId,
    scrapeId: input.claim.id,
    sha256: input.asset.sha256,
  });
  let wroteArtifact = false;
  if (!artifactId) {
    const artifact = await writeArtifact(db, store, {
      userId: input.claim.userId,
      scrapeId: input.claim.id,
      kind: "image",
      contentType: input.asset.mimeType,
      body: new Uint8Array(input.asset.body),
      claim: input.claim,
    });
    artifactId = artifact.id;
    wroteArtifact = true;
  }
  try {
    const saved = await upsertImageRow(db, input.claim, {
      url: input.image.url,
      pageUrl: input.pageUrl,
      artifactId,
      failureCode: null,
      httpStatus: input.asset.status,
      format,
      width: input.image.width,
      height: input.image.height,
      classification: input.image.classification,
      evidence: input.image.evidence,
      status: "completed",
      error: null,
    });
    return resultRow(saved);
  } catch (error) {
    if (wroteArtifact) {
      await deleteArtifact(db, store, {
        artifactId,
        userId: input.claim.userId,
      }).catch(() => undefined);
    }
    throw error;
  }
}

export interface PersistFailedImageInput extends PersistImageInput {
  failureCode: string;
  httpStatus: number | null;
  error: string;
}

/** Persists a real per-resource failure without fabricating a stored artifact. */
export async function persistFailedImage(
  db: Database,
  input: PersistFailedImageInput,
): Promise<ImageResultRow> {
  const saved = await upsertImageRow(db, input.claim, {
    url: input.image.url,
    pageUrl: input.pageUrl,
    artifactId: null,
    failureCode: input.failureCode,
    httpStatus: input.httpStatus,
    format: null,
    width: input.image.width,
    height: input.image.height,
    classification: input.image.classification,
    evidence: input.image.evidence,
    status: "failed",
    error: input.error.slice(0, 300),
  });
  return resultRow(saved);
}
