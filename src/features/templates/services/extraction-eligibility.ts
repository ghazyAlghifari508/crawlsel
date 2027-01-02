import { and, count, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type ScrapeArtifactRow,
  type ScrapeDocumentRow,
  scrapeArtifacts,
  scrapeDocuments,
  scrapes,
} from "~/db/schema";
import { designLanguageSchema } from "~/features/scrape/types/design-language";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import { TEMPLATE_ARTIFACT_RULES } from "~/features/templates/services/artifact-rules";
import type { TemplateStorageDeps } from "~/features/templates/services/artifacts";
import {
  type EligibleExtractionItem,
  type EligibleExtractionListQuery,
  type EligibleExtractionPage,
  type EligibleExtractionPreview,
  scrapeModeToTemplateType,
  templateTypeToScrapeMode,
} from "~/features/templates/types/creation";
import {
  deriveExtractionSourceUrl,
  deriveExtractionWebsiteName,
  inspectOwnedExtractionBundle,
  screenshotUrlFor,
  type VerifiedExtractionBundle,
} from "./extraction-bundle";

export {
  deriveExtractionSourceUrl,
  deriveExtractionWebsiteName,
  inspectOwnedExtractionBundle,
  type VerifiedExtractionBundle,
};

const ELIGIBLE_SCRAPE_MODES = ["design", "html"] as const;
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/**
 * Lists completed extractions owned by the requesting administrator that match
 * supported template types. Administrator status alone never exposes another
 * user's private extraction rows.
 */
export async function listEligibleExtractions(
  db: Database,
  viewer: TemplateViewer,
  query: EligibleExtractionListQuery,
): Promise<EligibleExtractionPage> {
  const actor = requireTemplateAdmin(viewer);
  const cleanSearch = query.search?.trim() ?? "";
  const modeFilter =
    query.type === "all"
      ? inArray(scrapes.mode, [...ELIGIBLE_SCRAPE_MODES])
      : eq(scrapes.mode, templateTypeToScrapeMode(query.type));

  const searchFilter = cleanSearch
    ? or(
        ilike(scrapes.title, `%${escapeLike(cleanSearch)}%`),
        ilike(scrapes.domain, `%${escapeLike(cleanSearch)}%`),
        ilike(scrapes.sourceUrl, `%${escapeLike(cleanSearch)}%`),
      )
    : undefined;

  const baseWhere = and(
    eq(scrapes.userId, actor.userId),
    eq(scrapes.status, "completed"),
    isNull(scrapes.deletedAt),
    inArray(scrapes.mode, [...ELIGIBLE_SCRAPE_MODES]),
  );
  const where = and(
    eq(scrapes.userId, actor.userId),
    eq(scrapes.status, "completed"),
    isNull(scrapes.deletedAt),
    modeFilter,
    searchFilter,
  );

  const [[anyRow], [totals], rows] = await Promise.all([
    db.select({ id: scrapes.id }).from(scrapes).where(baseWhere).limit(1),
    db.select({ total: count() }).from(scrapes).where(where),
    db
      .select()
      .from(scrapes)
      .where(where)
      .orderBy(desc(scrapes.updatedAt), desc(scrapes.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
  ]);

  const scrapeIds = rows.map((row) => row.id);
  const [artifacts, documents] =
    scrapeIds.length === 0
      ? [[], []]
      : await Promise.all([
          db
            .select()
            .from(scrapeArtifacts)
            .where(
              and(
                eq(scrapeArtifacts.userId, actor.userId),
                inArray(scrapeArtifacts.scrapeId, scrapeIds),
                eq(scrapeArtifacts.status, "active"),
              ),
            ),
          db
            .select()
            .from(scrapeDocuments)
            .where(
              and(
                eq(scrapeDocuments.userId, actor.userId),
                inArray(scrapeDocuments.scrapeId, scrapeIds),
              ),
            )
            .orderBy(desc(scrapeDocuments.version)),
        ]);

  const artifactsByScrape = new Map<string, ScrapeArtifactRow[]>();
  for (const artifact of artifacts) {
    const bucket = artifactsByScrape.get(artifact.scrapeId) ?? [];
    bucket.push(artifact);
    artifactsByScrape.set(artifact.scrapeId, bucket);
  }
  const latestDocByScrape = new Map<string, ScrapeDocumentRow>();
  for (const doc of documents) {
    if (!latestDocByScrape.has(doc.scrapeId)) latestDocByScrape.set(doc.scrapeId, doc);
  }

  const items: EligibleExtractionItem[] = rows.flatMap((row) => {
    const templateType = scrapeModeToTemplateType(row.mode);
    if (!templateType) return [];
    const list = artifactsByScrape.get(row.id) ?? [];
    const screenshot = list.find((a) => a.kind === "screenshot");
    let eligible = true;
    let ineligibleReason: string | null = null;
    let hasCanonicalData = false;
    let hasPreviewHtml = false;

    if (templateType === "html") {
      const html = list.find((a) => a.kind === "html");
      hasPreviewHtml = list.some((a) => a.kind === "preview_html");
      if (!html) {
        eligible = false;
        ineligibleReason = "Source HTML artifact is missing or expired.";
      } else if (html.byteLength > TEMPLATE_ARTIFACT_RULES.html_source.maxBytes) {
        eligible = false;
        ineligibleReason = "Source HTML exceeds the 5 MB template limit.";
      }
    } else {
      const doc = latestDocByScrape.get(row.id);
      if (!doc) {
        eligible = false;
        ineligibleReason = "DESIGN.md document is missing or expired.";
      } else if (
        Buffer.byteLength(doc.designMd, "utf8") > TEMPLATE_ARTIFACT_RULES.design_md.maxBytes
      ) {
        eligible = false;
        ineligibleReason = "DESIGN.md exceeds the 1 MB template limit.";
      } else {
        hasCanonicalData = Boolean(
          doc.designLanguage && designLanguageSchema.safeParse(doc.designLanguage).success,
        );
      }
    }

    return [
      {
        id: row.id,
        type: templateType,
        websiteName: deriveExtractionWebsiteName(row),
        sourceUrl: deriveExtractionSourceUrl(row),
        domain: row.domain,
        completedAt: row.updatedAt.toISOString(),
        eligible,
        ineligibleReason,
        screenshotUrl: screenshotUrlFor(row.id, screenshot),
        hasCanonicalData,
        hasPreviewHtml,
        aiEnrichment: row.metadata.aiEnrichment ?? null,
      },
    ];
  });

  const total = Number(totals?.total ?? 0);
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
    hasAny: Boolean(anyRow),
  };
}

export async function previewEligibleExtraction(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  scrapeId: string,
): Promise<EligibleExtractionPreview> {
  const actor = requireTemplateAdmin(viewer);
  const { preview } = await inspectOwnedExtractionBundle(
    deps.db,
    deps.store,
    actor.userId,
    scrapeId,
  );
  return preview;
}
