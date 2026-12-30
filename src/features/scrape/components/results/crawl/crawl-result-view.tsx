import { useEffect, useMemo, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import { loadCrawlPageDetail } from "~/features/scrape/services/crawl/result-client";
import { isCrawlScope } from "~/features/scrape/services/crawl/scope";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type {
  CrawlPageDetail,
  CrawlPageSummary,
  CrawlScopeInfo,
} from "~/features/scrape/types/crawl";
import { ResultTabs } from "../../shared/result-tabs";
import { CrawlBlueprintView } from "./crawl-blueprint-view";
import { CrawlPageDrawer } from "./crawl-page-drawer";
import { CrawlPagesTable } from "./crawl-pages-table";
import { CrawlSitemapGraph } from "./crawl-sitemap-graph";
import { type CrawlCounts, CrawlSummary } from "./crawl-summary";

type CrawlTab = "sitemap" | "pages" | "blueprint";

export interface CrawlResultDependencies {
  loadPage?: (scrapeId: string, pageId: string) => Promise<CrawlPageDetail>;
  loadExportPages?: (scrapeId: string) => Promise<CrawlPageDetail[]>;
}

/** Counters come from the persisted page rows, never from an inferred total. */
export function countCrawlPages(pages: ReadonlyArray<CrawlPageSummary>): CrawlCounts {
  let completed = 0;
  let failed = 0;
  let skipped = 0;
  let queued = 0;
  for (const page of pages) {
    if (page.status === "completed") completed += 1;
    else if (page.status === "failed") failed += 1;
    else if (page.status === "skipped") skipped += 1;
    else queued += 1;
  }
  return { discovered: pages.length, completed, failed, skipped, queued };
}

/** The crawl root is the seed row: depth 0 without a discovery parent. */
export function resolveCrawlRootId(pages: ReadonlyArray<CrawlPageSummary>): string | null {
  const seed =
    pages.find((page) => page.depth === 0 && !page.parentUrl) ??
    pages.find((page) => !page.parentUrl);
  return seed?.id ?? null;
}

/** Returns true when completed pages link to eligible in-scope pages not yet in the crawl set. */
function hasRemainingKnownCrawlPages(
  pages: ReadonlyArray<CrawlPageSummary>,
  scope: CrawlScopeInfo | null,
  sourceUrl: string,
): boolean {
  if (!scope || scope.urlRegex) return false;
  const knownUrls = new Set(pages.map((page) => page.url));
  for (const page of pages) {
    if (page.status !== "completed" || page.depth >= scope.maxDepth) continue;
    for (const target of page.outgoingPages) {
      if (!knownUrls.has(target) && isCrawlScope(target, sourceUrl, scope.followSubdomains)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Completed Crawl Website result as a focused exploration workspace: a compact
 * summary over three primary views (Sitemap, Pages, Blueprint) and one shared
 * contextual page drawer. Only the selected view is mounted, so the page no
 * longer stacks the sitemap, the inventory, and the blueprint at once.
 */
export function CrawlResultView({
  detail,
  deps = {},
}: {
  detail: ScrapeDetail;
  deps?: CrawlResultDependencies;
}) {
  const pages = detail.pages;
  const [activeTab, setActiveTab] = useState<CrawlTab>("sitemap");
  const [visited, setVisited] = useState<ReadonlySet<CrawlTab>>(() => new Set(["sitemap"]));
  const [selectedId, setSelectedId] = useState("");
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const counts = useMemo(() => countCrawlPages(pages), [pages]);
  const rootId = useMemo(() => resolveCrawlRootId(pages), [pages]);
  const hasRemainingPages = useMemo(
    () => hasRemainingKnownCrawlPages(pages, detail.crawlScope, detail.sourceUrl),
    [pages, detail.crawlScope, detail.sourceUrl],
  );
  const loadPage = deps.loadPage ?? loadCrawlPageDetail;

  // The first real page is selected once pages arrive, without overriding a
  // reader's selection or reopening a drawer they closed.
  useEffect(() => {
    setSelectedId((current) =>
      current && pages.some((page) => page.id === current) ? current : (pages[0]?.id ?? ""),
    );
    setDrawerId((current) =>
      current && pages.some((page) => page.id === current) ? current : null,
    );
  }, [pages]);

  // A view is mounted the first time it is opened and then kept mounted, so its
  // scroll, search, and fetched document survive tab switches. The blueprint is
  // never requested before the reader opens that tab.
  function selectTab(tab: CrawlTab) {
    setActiveTab(tab);
    setVisited((current) => (current.has(tab) ? current : new Set(current).add(tab)));
  }

  const drawerPage = drawerId ? (pages.find((page) => page.id === drawerId) ?? null) : null;
  const labels = copy.crawlResult.tabs;
  const panelIds: Record<CrawlTab, string> = {
    sitemap: "crawl-panel-sitemap",
    pages: "crawl-panel-pages",
    blueprint: "crawl-panel-blueprint",
  };

  if (pages.length === 0) {
    return (
      <section className="result crawl-result" aria-label={copy.crawlResult.sectionLabel}>
        <EmptyState variant="compact">
          <EmptyStateTitle as="h2">{copy.crawlResult.emptyTitle}</EmptyStateTitle>
          <EmptyStateDescription>{copy.crawlResult.emptyBody}</EmptyStateDescription>
        </EmptyState>
      </section>
    );
  }

  return (
    <section className="result crawl-result" aria-label={copy.crawlResult.sectionLabel}>
      <CrawlSummary
        counts={counts}
        maxPages={detail.crawlScope?.maxPages ?? null}
        hasRemainingPages={hasRemainingPages}
        status={detail.status === "failed" ? "failed" : "other"}
      />
      <ResultTabs
        value={activeTab}
        items={[
          { value: "sitemap", label: labels.sitemap },
          { value: "pages", label: labels.pages },
          { value: "blueprint", label: labels.blueprint },
        ]}
        onChange={selectTab}
        label={labels.label}
        panelId={(tab) => panelIds[tab]}
      />

      <div
        id={panelIds.sitemap}
        role="tabpanel"
        aria-labelledby={`${panelIds.sitemap}-tab`}
        hidden={activeTab !== "sitemap"}
        className="crawl-result__panel"
      >
        {visited.has("sitemap") ? (
          <CrawlSitemapGraph
            scrapeId={detail.id}
            pages={pages}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onOpenDetails={setDrawerId}
          />
        ) : null}
      </div>

      <div
        id={panelIds.pages}
        role="tabpanel"
        aria-labelledby={`${panelIds.pages}-tab`}
        hidden={activeTab !== "pages"}
        className="crawl-result__panel"
      >
        {visited.has("pages") ? (
          <CrawlPagesTable pages={pages} rootId={rootId} onOpen={setDrawerId} />
        ) : null}
      </div>

      <div
        id={panelIds.blueprint}
        role="tabpanel"
        aria-labelledby={`${panelIds.blueprint}-tab`}
        hidden={activeTab !== "blueprint"}
        className="crawl-result__panel"
      >
        {visited.has("blueprint") ? (
          <CrawlBlueprintView
            detail={detail}
            hasCompletedPages={counts.completed > 0}
            {...(deps.loadExportPages ? { loadExportPages: deps.loadExportPages } : {})}
          />
        ) : null}
      </div>

      <CrawlPageDrawer
        scrapeId={detail.id}
        page={drawerPage}
        onClose={() => setDrawerId(null)}
        loadPage={loadPage}
      />
    </section>
  );
}
