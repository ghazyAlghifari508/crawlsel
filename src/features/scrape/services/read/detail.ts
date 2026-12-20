import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeArtifactRow,
  type ScrapeRow,
  scrapeArtifacts,
  scrapeDocuments,
  scrapes,
} from "~/db/schema";
import type { ScrapeStatusSnapshot } from "~/features/scrape/types/detail";
import { ExtractionError } from "~/lib/errors";

interface ScrapeDetailArtifact {
  id: string;
  kind: ScrapeArtifactRow["kind"];
  contentType: string;
  byteLength: number;
  sha256: string;
  createdAt: string;
}

interface ScrapeDetailDocument {
  id: string;
  version: number;
  modelVersion: number | null;
  designMd: string;
  createdAt: string;
}

export interface ScrapeDetail
  extends Omit<ScrapeStatusSnapshot, "artifacts" | "document" | "metadata"> {
  metadata: ScrapeRow["metadata"];
  artifacts: ScrapeDetailArtifact[];
  document: ScrapeDetailDocument | null;
}

/**
 * Owner-scoped detail read. A foreign, missing or soft-deleted id is reported as
 * not found with the same error, so the route cannot be used to probe other
 * tenants' scrape ids.
 */
export async function readScrapeDetail(
  db: Database,
  input: { scrapeId: string; userId: string },
): Promise<ScrapeDetail> {
  const [row] = await db
    .select({
      id: scrapes.id,
      sourceUrl: scrapes.sourceUrl,
      domain: scrapes.domain,
      title: scrapes.title,
      mode: scrapes.mode,
      status: scrapes.status,
      metadata: scrapes.metadata,
      createdAt: scrapes.createdAt,
      updatedAt: scrapes.updatedAt,
    })
    .from(scrapes)
    .where(
      and(
        eq(scrapes.id, input.scrapeId),
        eq(scrapes.userId, input.userId),
        isNull(scrapes.deletedAt),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ExtractionError("INVALID_REQUEST", "Scrape not found.");
  }
  const [artifacts, documents] = await Promise.all([
    db
      .select({
        id: scrapeArtifacts.id,
        kind: scrapeArtifacts.kind,
        contentType: scrapeArtifacts.contentType,
        byteLength: scrapeArtifacts.byteLength,
        sha256: scrapeArtifacts.sha256,
        createdAt: scrapeArtifacts.createdAt,
      })
      .from(scrapeArtifacts)
      .where(
        and(
          eq(scrapeArtifacts.userId, input.userId),
          eq(scrapeArtifacts.scrapeId, input.scrapeId),
          inArray(scrapeArtifacts.status, ["active"]),
        ),
      )
      .orderBy(desc(scrapeArtifacts.createdAt)),
    db
      .select({
        id: scrapeDocuments.id,
        version: scrapeDocuments.version,
        modelVersion: scrapeDocuments.modelVersion,
        designMd: scrapeDocuments.designMd,
        createdAt: scrapeDocuments.createdAt,
      })
      .from(scrapeDocuments)
      .where(
        and(eq(scrapeDocuments.userId, input.userId), eq(scrapeDocuments.scrapeId, input.scrapeId)),
      )
      .orderBy(desc(scrapeDocuments.version))
      .limit(1),
  ]);
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    artifacts: artifacts.map((artifact) => ({
      ...artifact,
      createdAt: artifact.createdAt.toISOString(),
    })),
    document: documents[0]
      ? { ...documents[0], createdAt: documents[0].createdAt.toISOString() }
      : null,
  };
}
