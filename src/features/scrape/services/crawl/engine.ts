import type { CrawlPageContent } from "~/db/schema";
import type { ScrapeRequest } from "~/features/scrape/types/request";
import { robotsAllows } from "~/features/scrape/utils/robots";
import { ExtractionError, extractionErrorCodeForHttpStatus } from "~/lib/errors";
import { extractStructuredPage } from "./extract";
import { isCrawlScope } from "./scope";
import { matchesCrawlUrl } from "./url-filter";

type CrawlSettings = Extract<ScrapeRequest, { mode: "crawl" }>["settings"];

export interface CrawledPage {
  url: string;
  parentUrl: string | null;
  depth: number;
  status: "completed" | "failed" | "skipped";
  title: string | null;
  httpStatus: number | null;
  content: CrawlPageContent | null;
  error: string | null;
  failureCode: string | null;
}

export interface CrawlFrontierEntry {
  url: string;
  parentUrl: string | null;
  depth: number;
}

export interface CrawlDependencies {
  signal?: AbortSignal;
  completed?: ReadonlyArray<CrawledPage>;
  frontier?: ReadonlyArray<CrawlFrontierEntry>;
  onDiscovered?: (url: string, parentUrl: string, depth: number) => Promise<void>;
  load: (url: string) => Promise<{ html: string; status: number; finalUrl: string }>;
  robots: (origin: string) => Promise<string>;
  onPage?: (page: CrawledPage, discovered: number) => Promise<void>;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new ExtractionError("JOB_TIMEOUT");
  }
}

function pageErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message.slice(0, 300);
  return "The page could not be retrieved.";
}

/**
 * Bounded breadth-first crawl with a resumable frontier.
 *
 * Completed pages supplied by the caller's durable frontier are reused without
 * fetching them again; their observed links are re-evaluated so a crash
 * between discovery and page persistence can still recover. Page and URL
 * limits, scope, robots rules, and the isolated URL filter are enforced before
 * any additional page enters the queue.
 */
export async function crawlWebsite(
  seed: string,
  settings: CrawlSettings,
  deps: CrawlDependencies,
): Promise<CrawledPage[]> {
  const queue: CrawlFrontierEntry[] = [{ url: seed, parentUrl: null, depth: 0 }];
  const seen = new Set<string>([seed]);
  const frontier = [...(deps.frontier ?? [])].sort((a, b) => a.depth - b.depth);
  for (const entry of frontier) {
    if (entry.url === seed || seen.has(entry.url)) continue;
    seen.add(entry.url);
    queue.push(entry);
  }
  const pages: CrawledPage[] = [];
  const robots = new Map<string, string>();

  async function discoverLinks(
    links: ReadonlyArray<string>,
    parentUrl: string,
    depth: number,
  ): Promise<void> {
    if (depth >= settings.maxDepth) return;
    for (const url of links) {
      if (seen.size >= settings.maxPages || seen.has(url)) continue;
      if (!isCrawlScope(url, seed, settings.followSubdomains)) continue;
      if (!(await matchesCrawlUrl(settings.urlRegex, url))) continue;
      seen.add(url);
      queue.push({ url, parentUrl, depth: depth + 1 });
      await deps.onDiscovered?.(url, parentUrl, depth + 1);
    }
  }

  while (queue.length > 0 && pages.length < settings.maxPages) {
    throwIfAborted(deps.signal);
    const next = queue.shift();
    if (!next) break;
    if (
      next.depth > settings.maxDepth ||
      !isCrawlScope(next.url, seed, settings.followSubdomains)
    ) {
      continue;
    }

    const previous = deps.completed?.find(
      (row) => row.url === next.url && row.status === "completed" && row.content !== null,
    );
    if (previous?.content) {
      const page: CrawledPage = {
        url: previous.url,
        parentUrl: next.parentUrl ?? previous.parentUrl,
        depth: next.depth,
        status: "completed",
        title: previous.title,
        httpStatus: previous.httpStatus,
        content: previous.content,
        error: null,
        failureCode: null,
      };
      const observedLinks = [
        ...new Set([
          ...(previous.content.outgoingPages ?? previous.content.links),
          ...(deps.completed ?? [])
            .filter((row) => row.parentUrl === next.url)
            .map((row) => row.url),
        ]),
      ];
      await discoverLinks(observedLinks, next.url, next.depth);
      pages.push(page);
      await deps.onPage?.(page, seen.size);
      continue;
    }

    let page: CrawledPage = {
      url: next.url,
      parentUrl: next.parentUrl,
      depth: next.depth,
      status: "failed",
      title: null,
      httpStatus: null,
      content: null,
      error: null,
      failureCode: null,
    };
    let linksToDiscover: string[] = [];
    try {
      const parsed = new URL(next.url);
      let rules = robots.get(parsed.origin);
      if (rules === undefined) {
        rules = await deps.robots(parsed.origin);
        robots.set(parsed.origin, rules);
      }
      if (!robotsAllows(rules, `${parsed.pathname}${parsed.search}`)) {
        page = {
          ...page,
          status: "skipped",
          error: "Disallowed by robots.txt.",
          failureCode: "WEBSITE_ACCESS_DENIED",
        };
      } else {
        const captured = await deps.load(next.url);
        throwIfAborted(deps.signal);
        if (!isCrawlScope(captured.finalUrl, seed, settings.followSubdomains)) {
          throw new ExtractionError(
            "WEBSITE_BLOCKED",
            "The redirect destination is outside the crawl scope.",
          );
        }
        if (captured.status >= 400) {
          throw new ExtractionError(
            extractionErrorCodeForHttpStatus(captured.status),
            `HTTP ${captured.status}`,
            { httpStatus: captured.status },
          );
        }
        if (captured.status < 200 || captured.status >= 300) {
          throw new ExtractionError("WEBSITE_BLOCKED", `Unexpected HTTP ${captured.status}`, {
            httpStatus: captured.status,
          });
        }
        const extracted = extractStructuredPage({
          html: captured.html,
          finalUrl: captured.finalUrl,
          seed,
          settings,
        });
        linksToDiscover = extracted.content.outgoingPages ?? extracted.content.links;
        page = {
          ...page,
          status: "completed",
          title: extracted.title,
          httpStatus: captured.status,
          content: extracted.content,
        };
      }
    } catch (error) {
      throwIfAborted(deps.signal);
      if (
        error instanceof ExtractionError &&
        (error.failureReason === "lease-lost" || error.code === "STORAGE_FAILED")
      ) {
        throw error;
      }
      page = { ...page, error: pageErrorMessage(error) };
      if (error instanceof ExtractionError) {
        page.failureCode = error.code;
        if (error.httpStatus !== undefined) page.httpStatus = error.httpStatus;
      }
    }

    if (page.status === "completed") {
      await discoverLinks(linksToDiscover, page.url, page.depth);
    }
    pages.push(page);
    await deps.onPage?.(page, seen.size);
  }
  return pages;
}
