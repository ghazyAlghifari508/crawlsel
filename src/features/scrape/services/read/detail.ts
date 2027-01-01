import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeArtifactRow,
  type ScrapeRow,
  scrapeArtifacts,
  scrapeDocuments,
  scrapeImages,
  scrapes,
} from "~/db/schema";
import type { CrawlScopeInfo } from "~/features/scrape/types/crawl";
import { type DesignLanguage, designLanguageSchema } from "~/features/scrape/types/design-language";
import type { ScrapeImageDetail, ScrapeStatusSnapshot } from "~/features/scrape/types/detail";
import { scrapeRequestSchema } from "~/features/scrape/types/request";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { isTrackingResource } from "~/features/scrape/utils/images/tracking";
import { ExtractionError } from "~/lib/errors";
import { readCrawlPageSummaries } from "./crawl";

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
  designLanguage?: DesignLanguage | null;
  createdAt: string;
}

export interface ScrapeDetail
  extends Omit<ScrapeStatusSnapshot, "artifacts" | "document" | "metadata" | "images"> {
  metadata: ScrapeRow["metadata"];
  artifacts: ScrapeDetailArtifact[];
  images: ScrapeImageDetail[];
  document: ScrapeDetailDocument | null;
}

function crawlScopeFromStoredRequest(mode: ScrapeMode, raw: unknown): CrawlScopeInfo | null {
  if (mode !== "crawl" || raw === null || raw === undefined) return null;
  const parsed = scrapeRequestSchema.safeParse(raw);
  if (!parsed.success || parsed.data.mode !== "crawl") return null;
  const settings = parsed.data.settings;
  return {
    maxPages: settings.maxPages,
    maxDepth: settings.maxDepth,
    followSubdomains: settings.followSubdomains,
    urlRegex: settings.urlRegex,
  };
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
      request: scrapes.request,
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
  const crawlScope = crawlScopeFromStoredRequest(row.mode, row.request);
  const includeRelations = row.status === "completed" || row.status === "failed";
  const [artifacts, documents, images, pages] = await Promise.all([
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
        designLanguage: scrapeDocuments.designLanguage,
        createdAt: scrapeDocuments.createdAt,
      })
      .from(scrapeDocuments)
      .where(
        and(eq(scrapeDocuments.userId, input.userId), eq(scrapeDocuments.scrapeId, input.scrapeId)),
      )
      .orderBy(desc(scrapeDocuments.version))
      .limit(1),
    row.mode === "images"
      ? db
          .select({
            id: scrapeImages.id,
            url: scrapeImages.url,
            pageUrl: scrapeImages.pageUrl,
            artifactId: scrapeArtifacts.id,
            failureCode: scrapeImages.failureCode,
            httpStatus: scrapeImages.httpStatus,
            format: scrapeImages.format,
            width: scrapeImages.width,
            height: scrapeImages.height,
            classification: scrapeImages.classification,
            evidence: scrapeImages.evidence,
            status: scrapeImages.status,
            error: scrapeImages.error,
          })
          .from(scrapeImages)
          .leftJoin(
            scrapeArtifacts,
            and(
              eq(scrapeImages.artifactId, scrapeArtifacts.id),
              eq(scrapeArtifacts.userId, scrapeImages.userId),
              eq(scrapeArtifacts.scrapeId, scrapeImages.scrapeId),
              eq(scrapeArtifacts.status, "active"),
            ),
          )
          .where(
            and(eq(scrapeImages.userId, input.userId), eq(scrapeImages.scrapeId, input.scrapeId)),
          )
          .orderBy(asc(scrapeImages.url))
      : Promise.resolve([]),
    row.mode === "crawl"
      ? readCrawlPageSummaries(db, {
          userId: input.userId,
          scrapeId: input.scrapeId,
          includeRelations,
        })
      : Promise.resolve([]),
  ]);
  const { request: _storedRequest, ...rowFields } = row;
  const latest = documents[0];
  const language = designLanguageSchema.safeParse(latest?.designLanguage);
  const metadata = { ...row.metadata };
  if (language.success || metadata.visualEvidence?.version === 2) {
    metadata.hasDesignEvidence = metadata.visualEvidence !== undefined;
    if (metadata.visualEvidence)
      metadata.designCaptureContexts = [
        metadata.visualEvidence,
        ...(metadata.visualEvidence.additionalViews ?? []),
      ].map((view) => ({
        ...view.viewport,
        colorScheme: view.colorScheme ?? "auto",
        sourceUrl: view.sourceUrl,
      }));
    delete metadata.visualEvidence;
  }
  return {
    ...rowFields,
    metadata,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    crawlScope,
    pages,
    artifacts: artifacts.map((artifact) => ({
      ...artifact,
      createdAt: artifact.createdAt.toISOString(),
    })),
    // Results stored before exclusion existed still list tracking requests. The
    // rows and artifacts stay untouched; confirmed ones are only left out here.
    images: images.filter(
      (image) =>
        !isTrackingResource({
          urls: [image.url],
          sources: image.evidence.sources,
          width: image.width,
          height: image.height,
        }),
    ),
    document: latest
      ? {
          ...latest,
          designLanguage: language.success ? language.data : null,
          createdAt: latest.createdAt.toISOString(),
        }
      : null,
  };
}
