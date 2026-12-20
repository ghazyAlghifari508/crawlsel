import { setTimeout as wait } from "node:timers/promises";
import { sql } from "drizzle-orm";
import type { ScrapeMetadata } from "~/db/schema";
import type { ExtractionHandler } from "~/features/scrape/services/jobs/handlers";
import { createRobotsLoader, type RobotsFetcher } from "~/features/scrape/services/robots-policy";
import { CRAWL_REQUEST_GAP_MS, SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { parseScrapeRequest, type ScrapeRequest } from "~/features/scrape/types/request";
import { FETCH_MAX_HTML_BYTES } from "~/lib/constants";
import { ExtractionError } from "~/lib/errors";
import { fetchAsset } from "~/lib/fetch-html";
import { classifyCrawlFailures } from "./classify";
import { type CrawledPage, type CrawlFrontierEntry, crawlWebsite } from "./engine";
import {
  crawlMetadataCounters,
  insertDiscoveredCrawlPage,
  loadCrawlPageCounts,
  loadCrawlPages,
  summarizeCrawlStatuses,
  upsertCrawlPage,
} from "./persistence";
import { isCrawlScope } from "./scope";
import { CrawlUrlFilterError } from "./url-filter";

type CrawlRequest = Extract<ScrapeRequest, { mode: "crawl" }>;

export interface CrawlExtractionDependencies {
  /** Test seam for the guarded HTTP transport; production uses fetchAsset. */
  fetchAsset?: RobotsFetcher;
  /** Test seam for deterministic pacing observation; production waits in real time. */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Test seam for the audited 1 second per-origin floor. */
  requestGapMs?: number;
}

function parseCrawlRequest(raw: unknown): CrawlRequest {
  const request = parseScrapeRequest(raw);
  if (request.mode !== "crawl") {
    throw new ExtractionError("INVALID_REQUEST", "The job request is not a website crawl.");
  }
  return request;
}

function abortCheck(signal: AbortSignal): void {
  if (signal.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

function leaseLostError(): ExtractionError {
  return new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
    failureReason: "lease-lost",
  });
}

function isHtmlContentType(value: string): boolean {
  return /^\s*(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(value);
}

async function realWait(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new ExtractionError("JOB_TIMEOUT");
  try {
    await wait(ms, undefined, { signal });
  } catch {
    throw new ExtractionError("JOB_TIMEOUT");
  }
}

/**
 * Crawl Website handler: bounded HTTP crawling over the shared guarded
 * transport and PostgreSQL frontier, with robots.txt and crawl-delay pacing.
 * No browser is acquired; JavaScript-rendered content is not claimed.
 */
export function createCrawlExtractionHandler(
  deps: CrawlExtractionDependencies = {},
): ExtractionHandler {
  const fetcher: RobotsFetcher = deps.fetchAsset ?? fetchAsset;
  const sleep = deps.wait ?? realWait;
  const requestGapMs = deps.requestGapMs ?? CRAWL_REQUEST_GAP_MS;

  return async (context) => {
    const request = parseCrawlRequest(context.scrape.request);
    const { db, scrape, claim, signal, updater } = context;
    abortCheck(signal);

    const existing = await loadCrawlPages(db, { userId: scrape.userId, scrapeId: scrape.id });
    const initialCounts = summarizeCrawlStatuses(existing.map((row) => row.status));
    const now = new Date().toISOString();
    const startMetadata: Partial<ScrapeMetadata> = {
      mode: "crawl",
      activity: "Opening pages and following links",
      activityStartedAt: now,
      attempt: Math.max(1, scrape.jobAttempts),
      ...crawlMetadataCounters(initialCounts),
    };
    if (scrape.status === "queued") {
      await updater({ status: "capturing", metadata: startMetadata });
    } else {
      await updater({ metadata: startMetadata });
    }

    const loadRobots = createRobotsLoader(signal, fetcher);
    const crawlDelays = new Map<string, number>();

    const robots = async (origin: string): Promise<string> => {
      const policy = await loadRobots(origin);
      const crawlDelayMs = Math.round(policy.crawlDelaySeconds * 1000);
      if (crawlDelayMs > SCRAPE_LIMITS.maxCrawlDelayMs) {
        throw new ExtractionError(
          "WEBSITE_ACCESS_DENIED",
          "The website's robots.txt crawl delay exceeds the job time limit.",
        );
      }
      crawlDelays.set(origin, Math.max(requestGapMs, crawlDelayMs));
      return policy.content;
    };

    const frontier: CrawlFrontierEntry[] = existing.map((row) => ({
      url: row.url,
      parentUrl: row.parentUrl,
      depth: row.depth,
    }));
    const completedPages: CrawledPage[] = existing.flatMap((row) =>
      row.status === "completed" && row.content !== null
        ? [
            {
              url: row.url,
              parentUrl: row.parentUrl,
              depth: row.depth,
              status: "completed" as const,
              title: row.title,
              httpStatus: row.httpStatus,
              content: row.content,
              error: null,
              failureCode: null,
            },
          ]
        : [],
    );

    let results: CrawledPage[];
    try {
      results = await crawlWebsite(request.url, request.settings, {
        signal,
        frontier,
        completed: completedPages,
        onDiscovered: async (url, parentUrl, depth) => {
          await insertDiscoveredCrawlPage(db, claim, { url, parentUrl, depth });
        },
        load: async (url) => {
          const origin = new URL(url).origin;
          return db.transaction(async (tx) => {
            // Serialize per origin and keep the audited minimum gap before each request.
            await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${origin}))`);
            await sleep(crawlDelays.get(origin) ?? requestGapMs, signal);
            abortCheck(signal);
            try {
              const result = await fetcher(url, 0, {
                maxBytes: FETCH_MAX_HTML_BYTES,
                signal,
                allowUrl: (target) =>
                  isCrawlScope(target, request.url, request.settings.followSubdomains),
              });
              if (
                result.status >= 200 &&
                result.status < 300 &&
                !isHtmlContentType(result.contentType)
              ) {
                throw new ExtractionError(
                  "NO_ANALYZABLE_CONTENT",
                  "The page response is not HTML and cannot be crawled.",
                  { httpStatus: result.status },
                );
              }
              return {
                html: result.body.toString("utf8"),
                status: result.status,
                finalUrl: result.finalUrl,
              };
            } catch (error) {
              if (error instanceof ExtractionError && error.code === "PRIVATE_URL_BLOCKED") {
                throw new ExtractionError(
                  "WEBSITE_BLOCKED",
                  "The destination is outside the crawl scope.",
                );
              }
              throw error;
            }
          });
        },
        robots,
        onPage: async (page) => {
          await upsertCrawlPage(db, claim, page);
          const counts = await loadCrawlPageCounts(db, {
            userId: scrape.userId,
            scrapeId: scrape.id,
          });
          await updater({
            metadata: {
              mode: "crawl",
              ...crawlMetadataCounters(counts),
              activity: page.url,
              activityStartedAt: new Date().toISOString(),
            },
          });
        },
      });
    } catch (error) {
      if (error instanceof CrawlUrlFilterError) {
        throw new ExtractionError("INVALID_REQUEST", error.message);
      }
      throw error;
    }
    abortCheck(signal);

    const finalCounts = await loadCrawlPageCounts(db, {
      userId: scrape.userId,
      scrapeId: scrape.id,
    });
    const finalCounters = crawlMetadataCounters(finalCounts);
    if (!results.some((page) => page.status === "completed")) {
      await updater({
        metadata: {
          mode: "crawl",
          ...finalCounters,
          activity: "No pages could be retrieved",
          activityStartedAt: new Date().toISOString(),
        },
      });
      const classification = classifyCrawlFailures(
        results.map((page) => ({ code: page.failureCode, httpStatus: page.httpStatus })),
      );
      throw new ExtractionError(
        classification.code,
        "No page could be retrieved. Page failure evidence is recorded in the crawl result.",
        classification.httpStatus === undefined ? {} : { httpStatus: classification.httpStatus },
      );
    }

    const finished = await updater.complete({
      mode: "crawl",
      ...finalCounters,
      activity: "The crawl result is ready",
    });
    if (!finished) throw leaseLostError();
  };
}

export const crawlExtractionHandler = createCrawlExtractionHandler();
