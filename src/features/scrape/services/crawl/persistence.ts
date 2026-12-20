import { and, asc, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type InsertScrapePageRow,
  type ScrapeMetadata,
  type ScrapePageRow,
  scrapePages,
  scrapes,
} from "~/db/schema";
import { type ScrapeJobClaim, scrapeClaimPredicate } from "~/features/scrape/services/jobs/lease";
import { ExtractionError } from "~/lib/errors";
import type { CrawledPage, CrawlFrontierEntry } from "./engine";

export interface CrawlPageCounts {
  discovered: number;
  visited: number;
  completed: number;
  skipped: number;
  failed: number;
  queued: number;
}

function leaseLostError(): ExtractionError {
  return new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
    failureReason: "lease-lost",
  });
}

/** Owner-scoped persisted pages for a crawl frontier and result view. */
export async function loadCrawlPages(
  db: Database,
  input: { userId: string; scrapeId: string },
): Promise<ScrapePageRow[]> {
  return db
    .select()
    .from(scrapePages)
    .where(and(eq(scrapePages.userId, input.userId), eq(scrapePages.scrapeId, input.scrapeId)))
    .orderBy(asc(scrapePages.depth), asc(scrapePages.url));
}

/** Persists a discovered frontier URL under the active claim fence. */
export async function insertDiscoveredCrawlPage(
  db: Database,
  claim: ScrapeJobClaim,
  entry: CrawlFrontierEntry,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(scrapeClaimPredicate(claim))
      .for("update")
      .limit(1);
    if (!owner) throw leaseLostError();
    await tx
      .insert(scrapePages)
      .values({
        scrapeId: claim.id,
        userId: claim.userId,
        url: entry.url,
        parentUrl: entry.parentUrl,
        depth: entry.depth,
        status: "queued",
      })
      .onConflictDoNothing();
  });
}

/** Upserts one processed page result under the active claim fence. */
export async function upsertCrawlPage(
  db: Database,
  claim: ScrapeJobClaim,
  page: CrawledPage,
): Promise<void> {
  const values: InsertScrapePageRow = {
    scrapeId: claim.id,
    userId: claim.userId,
    url: page.url,
    parentUrl: page.parentUrl,
    depth: page.depth,
    status: page.status,
    title: page.title,
    httpStatus: page.httpStatus,
    content: page.content,
    error: page.error ? page.error.slice(0, 300) : null,
    failureCode: page.failureCode ?? null,
  };
  await db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(scrapeClaimPredicate(claim))
      .for("update")
      .limit(1);
    if (!owner) throw leaseLostError();
    await tx
      .insert(scrapePages)
      .values(values)
      .onConflictDoUpdate({
        target: [scrapePages.userId, scrapePages.scrapeId, scrapePages.url],
        set: {
          parentUrl: page.parentUrl,
          depth: page.depth,
          status: page.status,
          title: page.title,
          httpStatus: page.httpStatus,
          content: page.content,
          error: values.error ?? null,
          failureCode: page.failureCode ?? null,
          updatedAt: new Date(),
        },
      });
  });
}

export function summarizeCrawlStatuses(statuses: ReadonlyArray<string>): CrawlPageCounts {
  let completed = 0;
  let skipped = 0;
  let failed = 0;
  let queued = 0;
  for (const status of statuses) {
    if (status === "completed") completed += 1;
    else if (status === "skipped") skipped += 1;
    else if (status === "failed") failed += 1;
    else if (status === "queued") queued += 1;
  }
  return {
    discovered: statuses.length,
    visited: completed + skipped + failed,
    completed,
    skipped,
    failed,
    queued,
  };
}

export async function loadCrawlPageCounts(
  db: Database,
  input: { userId: string; scrapeId: string },
): Promise<CrawlPageCounts> {
  const rows = await db
    .select({ status: scrapePages.status })
    .from(scrapePages)
    .where(and(eq(scrapePages.userId, input.userId), eq(scrapePages.scrapeId, input.scrapeId)));
  return summarizeCrawlStatuses(rows.map((row) => row.status));
}

export function crawlMetadataCounters(
  counts: CrawlPageCounts,
): Pick<
  ScrapeMetadata,
  "discoveredPages" | "visitedPages" | "completedPages" | "skippedPages" | "failedResources"
> {
  return {
    discoveredPages: counts.discovered,
    visitedPages: counts.visited,
    completedPages: counts.completed,
    skippedPages: counts.skipped,
    failedResources: counts.failed,
  };
}
