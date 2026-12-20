import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type CrawlPageContent, type ScrapePageRow, scrapePages, scrapes } from "~/db/schema";
import {
  type CrawlPageDetail,
  type CrawlPageSummary,
  crawlPageContentSchema,
} from "~/features/scrape/types/crawl";
import { ExtractionError } from "~/lib/errors";

function parseStoredContent(raw: unknown): CrawlPageContent | null {
  if (raw === null || raw === undefined) return null;
  const parsed = crawlPageContentSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ExtractionError("STORAGE_FAILED", "Stored crawl page content is not valid.");
  }
  return parsed.data;
}

function summaryFromRow(row: ScrapePageRow, includeRelations: boolean): CrawlPageSummary {
  const content = parseStoredContent(row.content);
  const outgoing = includeRelations
    ? (content?.outgoingPages ?? content?.links ?? []).slice(0, 200)
    : [];
  return {
    id: row.id,
    url: row.url,
    parentUrl: row.parentUrl,
    depth: row.depth,
    status: row.status,
    title: row.title,
    httpStatus: row.httpStatus,
    error: row.error,
    failureCode: row.failureCode,
    outgoingPages: outgoing,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function detailFromRow(row: ScrapePageRow): CrawlPageDetail {
  return {
    ...summaryFromRow(row, true),
    content: parseStoredContent(row.content),
  };
}

async function assertOwnedCrawl(db: Database, input: { userId: string; scrapeId: string }) {
  const [row] = await db
    .select({ id: scrapes.id })
    .from(scrapes)
    .where(
      and(
        eq(scrapes.id, input.scrapeId),
        eq(scrapes.userId, input.userId),
        eq(scrapes.mode, "crawl"),
        isNull(scrapes.deletedAt),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ExtractionError("INVALID_REQUEST", "Extraction not found.");
  }
}

/** Owner-scoped page summaries for polling; relations are loaded once terminal. */
export async function readCrawlPageSummaries(
  db: Database,
  input: { userId: string; scrapeId: string; includeRelations: boolean },
): Promise<CrawlPageSummary[]> {
  const rows = await db
    .select()
    .from(scrapePages)
    .where(and(eq(scrapePages.userId, input.userId), eq(scrapePages.scrapeId, input.scrapeId)))
    .orderBy(asc(scrapePages.depth), asc(scrapePages.url));
  return rows.map((row) => summaryFromRow(row, input.includeRelations));
}

/** Owner-scoped single page content for the lazy Page Explorer. */
export async function readCrawlPage(
  db: Database,
  input: { userId: string; scrapeId: string; pageId: string },
): Promise<CrawlPageDetail> {
  if (input.pageId.length < 1 || input.pageId.length > 64) {
    throw new ExtractionError("INVALID_REQUEST", "Crawl page not found.");
  }
  await assertOwnedCrawl(db, input);
  const [row] = await db
    .select()
    .from(scrapePages)
    .where(
      and(
        eq(scrapePages.id, input.pageId),
        eq(scrapePages.scrapeId, input.scrapeId),
        eq(scrapePages.userId, input.userId),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ExtractionError("INVALID_REQUEST", "Crawl page not found.");
  }
  return detailFromRow(row);
}

/** Owner-scoped complete page content used only for explicit blueprint export. */
export async function readCrawlPages(
  db: Database,
  input: { userId: string; scrapeId: string },
): Promise<CrawlPageDetail[]> {
  await assertOwnedCrawl(db, input);
  const rows = await db
    .select()
    .from(scrapePages)
    .where(and(eq(scrapePages.userId, input.userId), eq(scrapePages.scrapeId, input.scrapeId)))
    .orderBy(asc(scrapePages.depth), asc(scrapePages.url));
  return rows.map(detailFromRow);
}
