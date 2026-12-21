import { type RefObject, useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { loadCrawlPageDetail } from "~/features/scrape/services/crawl/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";
import type { CrawlPageDetail, CrawlPageSummary } from "~/features/scrape/types/crawl";
import { CrawlPageDetailView } from "./crawl-page-detail";
import { crawlStatusMark, crawlStatusText } from "./crawl-page-status";

interface LoadedPage {
  pageId: string;
  status: CrawlPageSummary["status"];
  detail: CrawlPageDetail;
}

/**
 * Explores one persisted page. Completed page content is fetched on demand and
 * cached for the current selection instead of inflating the polling payload.
 */
export function CrawlPageExplorer({
  scrapeId,
  page,
  loadPage = loadCrawlPageDetail,
  sectionRef,
}: {
  scrapeId: string;
  page: CrawlPageSummary | null;
  loadPage?: (scrapeId: string, pageId: string) => Promise<CrawlPageDetail>;
  sectionRef: RefObject<HTMLElement | null>;
}) {
  const [loaded, setLoaded] = useState<LoadedPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cacheRef = useRef(new Map<string, CrawlPageDetail>());

  useEffect(() => {
    if (!page) {
      setLoaded(null);
      setLoading(false);
      setError(null);
      return;
    }
    if (page.status !== "completed") {
      setLoaded(null);
      setLoading(false);
      setError(null);
      return;
    }
    if (loaded && loaded.pageId === page.id && loaded.status === page.status) {
      setLoading(false);
      setError(null);
      return;
    }
    const cached = cacheRef.current.get(page.id);
    if (cached) {
      setLoaded({ pageId: page.id, status: page.status, detail: cached });
      setLoading(false);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void loadPage(scrapeId, page.id)
      .then((detail) => {
        if (!active) return;
        cacheRef.current.set(page.id, detail);
        setLoaded({ pageId: page.id, status: page.status, detail });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(
          cause instanceof ScrapeApiError && cause.code === "UNAUTHENTICATED"
            ? copy.auth.notice.expiredBody
            : copy.crawlResult.loadPageFailed,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadPage, loaded, page, scrapeId]);

  const detail = loaded && page && loaded.pageId === page.id ? loaded.detail : null;

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="crawl-page-explorer-title"
      className="crawl-panel crawl-explorer"
    >
      <h2 id="crawl-page-explorer-title" className="crawl-panel__title">
        {copy.crawlResult.explorerTitle}
      </h2>
      {!page ? (
        <p className="crawl-detail__muted">{copy.crawlResult.noPageSelected}</p>
      ) : detail ? (
        <CrawlPageDetailView page={detail} />
      ) : (
        <div className="crawl-detail">
          <div className="crawl-detail__status-row">
            <span className={`crawl-status crawl-status--${page.status}`}>
              <span aria-hidden="true">{crawlStatusMark(page.status)}</span>
              {crawlStatusText(page.status)}
            </span>
            {page.httpStatus !== null ? (
              <span className="crawl-detail__http">HTTP {page.httpStatus}</span>
            ) : null}
            <span className="crawl-detail__http">depth {page.depth}</span>
          </div>
          <h3 className="crawl-detail__title">
            {page.title ?? copy.crawlResult.pageFallbackTitle}
          </h3>
          <p className="crawl-detail__url">{page.url}</p>
          {page.status === "completed" && loading ? (
            <p className="crawl-detail__muted">{copy.crawlResult.loadingPage}</p>
          ) : null}
          {page.status === "queued" ? (
            <p className="crawl-detail__notice">{copy.crawlResult.queuedNote}</p>
          ) : null}
          {page.status === "skipped" ? (
            <p className="crawl-detail__notice">
              {copy.crawlResult.skippedNote}
              {page.error ? ` ${page.error}` : ""}
            </p>
          ) : null}
          {page.status === "failed" ? (
            <p role="alert" className="crawl-detail__notice crawl-detail__notice--error">
              {page.error ?? copy.crawlResult.loadPageFailed}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="crawl-detail__notice crawl-detail__notice--error">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
