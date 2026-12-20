import type { CrawlBlueprintScope, CrawlStoredPage } from "~/features/scrape/types/crawl";

export interface BlueprintCoverage {
  discovered: number;
  completed: number;
  skipped: number;
  failed: number;
  queued: number;
  minDepth: number | null;
  maxDepth: number | null;
  pageLimitReached: boolean;
  depthLimitReached: boolean;
  stoppedByPageLimit: boolean;
}

/** Derives coverage facts from persisted pages and the configured scope. */
export function deriveCoverage(
  pages: ReadonlyArray<CrawlStoredPage>,
  scope?: CrawlBlueprintScope,
): BlueprintCoverage {
  const depths = pages.map((row) => row.depth);
  const maxDepth = depths.length > 0 ? Math.max(...depths) : null;
  const minDepth = depths.length > 0 ? Math.min(...depths) : null;
  const pageLimitReached = scope ? pages.length >= scope.maxPages : false;
  const depthLimitReached = scope ? maxDepth !== null && maxDepth >= scope.maxDepth : false;
  return {
    discovered: pages.length,
    completed: pages.filter((row) => row.status === "completed").length,
    skipped: pages.filter((row) => row.status === "skipped").length,
    failed: pages.filter((row) => row.status === "failed").length,
    queued: pages.filter((row) => row.status === "queued").length,
    minDepth,
    maxDepth,
    pageLimitReached,
    depthLimitReached,
    stoppedByPageLimit: Boolean(scope && pageLimitReached && !depthLimitReached),
  };
}
