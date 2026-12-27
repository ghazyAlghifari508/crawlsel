import { useEffect, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import {
  loadCrawlExportPages,
  loadCrawlPageDetail,
} from "~/features/scrape/services/crawl/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { CrawlPageDetail, CrawlPageSummary } from "~/features/scrape/types/crawl";
import { buildWebsiteBlueprint } from "~/features/scrape/utils/crawl/blueprint";
import { CrawlOverview, type CrawlOverviewCounts } from "./crawl-overview";
import { CrawlPageExplorer } from "./crawl-page-explorer";
import { CrawlPageInventory } from "./crawl-page-inventory";
import { CrawlSitemapGraph } from "./crawl-sitemap-graph";

export interface CrawlResultDependencies {
  loadPage?: (scrapeId: string, pageId: string) => Promise<CrawlPageDetail>;
  loadExportPages?: (scrapeId: string) => Promise<CrawlPageDetail[]>;
}

export function resolveSelectedPageId(
  pages: ReadonlyArray<CrawlPageSummary>,
  current: string,
): string {
  if (current && pages.some((page) => page.id === current)) return current;
  return pages[0]?.id ?? "";
}

/**
 * Crawl Website result: real overview counters, visual sitemap, page inventory
 * and a Page Explorer whose content is loaded on demand. Blueprint export loads
 * the complete persisted pages only when the reader asks for the document.
 */
export function CrawlResultView({
  detail,
  deps = {},
}: {
  detail: ScrapeDetail;
  deps?: CrawlResultDependencies;
}) {
  const pages = detail.pages;
  const [selectedId, setSelectedId] = useState(pages[0]?.id ?? "");
  const [downloading, setDownloading] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);
  const explorerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setSelectedId((current) => resolveSelectedPageId(pages, current));
  }, [pages]);

  const selectedPage = pages.find((row) => row.id === selectedId) ?? null;
  const counts: CrawlOverviewCounts = {
    discovered: pages.length,
    completed: pages.filter((row) => row.status === "completed").length,
    skipped: pages.filter((row) => row.status === "skipped").length,
    failed: pages.filter((row) => row.status === "failed").length,
    pending: pages.filter((row) => row.status === "queued").length,
  };

  function focusExplorer(): void {
    const explorer = explorerRef.current;
    if (!explorer) return;
    explorer.scrollIntoView?.({ behavior: "smooth", block: "start" });
    explorer.focus?.();
  }

  async function download(): Promise<void> {
    if (downloading) return;
    setDownloading(true);
    setDownloadNotice(null);
    try {
      const loader = deps.loadExportPages ?? loadCrawlExportPages;
      const fullPages = await loader(detail.id);
      const markdown = buildWebsiteBlueprint({
        pages: fullPages,
        sourceUrl: detail.sourceUrl,
        ...(detail.crawlScope ? { scope: detail.crawlScope } : {}),
        ...(detail.metadata.capturedAt ? { capturedAt: detail.metadata.capturedAt } : {}),
        domain: detail.domain,
      });
      const url = URL.createObjectURL(
        new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "website-blueprint.md";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadNotice({ tone: "info", text: copy.crawlResult.downloadStarted });
    } catch (cause) {
      setDownloadNotice({
        tone: "error",
        text:
          cause instanceof ScrapeApiError && cause.code === "UNAUTHENTICATED"
            ? copy.auth.notice.expiredBody
            : copy.crawlResult.downloadFailed,
      });
    } finally {
      setDownloading(false);
    }
  }

  const loadPage = deps.loadPage ?? loadCrawlPageDetail;

  return (
    <section className="result crawl-result" aria-label={copy.crawlResult.sectionLabel}>
      <CrawlOverview
        detail={detail}
        counts={counts}
        downloading={downloading}
        onDownload={() => void download()}
      />
      {downloadNotice ? (
        <p
          className={downloadNotice.tone === "error" ? "notice notice--error" : "notice"}
          role={downloadNotice.tone === "error" ? "alert" : "status"}
        >
          {downloadNotice.text}
        </p>
      ) : null}
      {pages.length === 0 ? (
        <EmptyState variant="compact">
          <EmptyStateTitle as="h3">{copy.crawlResult.emptyTitle}</EmptyStateTitle>
          <EmptyStateDescription>{copy.crawlResult.emptyBody}</EmptyStateDescription>
        </EmptyState>
      ) : (
        <>
          <section className="crawl-result__sitemap" aria-labelledby="crawl-sitemap-title">
            <h2 id="crawl-sitemap-title" className="crawl-section-title">
              {copy.crawlResult.sitemapTitle}
            </h2>
            <CrawlSitemapGraph
              pages={pages}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onViewDetails={focusExplorer}
            />
          </section>
          <div className="crawl-split">
            <CrawlPageInventory pages={pages} selectedId={selectedId} onSelect={setSelectedId} />
            <CrawlPageExplorer
              scrapeId={detail.id}
              page={selectedPage}
              loadPage={loadPage}
              sectionRef={explorerRef}
            />
          </div>
        </>
      )}
    </section>
  );
}
