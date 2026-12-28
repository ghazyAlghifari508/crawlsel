import { ArrowSquareOutIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { copy } from "~/config/copy";
import { loadCrawlPageDetail } from "~/features/scrape/services/crawl/result-client";
import { ScrapeApiError } from "~/features/scrape/services/http/client";
import type { CrawlPageDetail, CrawlPageSummary } from "~/features/scrape/types/crawl";
import { crawlUrlPath } from "~/features/scrape/utils/crawl/url-label";
import { safeHttpUrl } from "~/lib/safe-url";
import { CrawlPageDetailViews } from "./crawl-page-detail-views";

type DetailTab = "overview" | "content" | "headings" | "links" | "images";

const DETAIL_TABS: readonly DetailTab[] = ["overview", "content", "headings", "links", "images"];

interface LoadedPage {
  pageId: string;
  detail: CrawlPageDetail;
}

/**
 * Contextual page explorer shared by the Sitemap and Pages views. It is a
 * dismissible right-side drawer that only exists while a page is open, loads
 * that page's content on demand, and caches pages already inspected so
 * reopening one never refetches.
 */
export function CrawlPageDrawer({
  scrapeId,
  page,
  onClose,
  loadPage = loadCrawlPageDetail,
}: {
  scrapeId: string;
  page: CrawlPageSummary | null;
  onClose: () => void;
  loadPage?: (scrapeId: string, pageId: string) => Promise<CrawlPageDetail>;
}) {
  const [loaded, setLoaded] = useState<LoadedPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<DetailTab>("overview");
  const cacheRef = useRef(new Map<string, CrawlPageDetail>());
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const panelId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labels = copy.crawlResult.detail;
  const loadFailed = labels.loadPageFailed;
  const pageId = page?.id ?? null;
  const status = page?.status ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the same fetch after a retry.
  useEffect(() => {
    if (!pageId) return;
    setTab("overview");
    if (status !== "completed") {
      setLoaded(null);
      setLoading(false);
      setError(null);
      return;
    }
    const cached = cacheRef.current.get(pageId);
    if (cached) {
      setLoaded({ pageId, detail: cached });
      setLoading(false);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void loadPage(scrapeId, pageId)
      .then((detail) => {
        if (!active) return;
        cacheRef.current.set(pageId, detail);
        setLoaded({ pageId, detail });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(
          cause instanceof ScrapeApiError && cause.code === "UNAUTHENTICATED"
            ? copy.auth.notice.expiredBody
            : loadFailed,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pageId, status, scrapeId, loadPage, attempt, loadFailed]);

  // Focus moves into the drawer when it opens and returns to the trigger on close.
  // Switching pages inside an open drawer keeps focus where the reader is.
  const open = page !== null;
  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => {
      returnFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!page) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [page, onClose]);

  if (!page) return null;

  const detail = loaded && loaded.pageId === page.id ? loaded.detail : null;
  const externalUrl = safeHttpUrl(page.url);
  const title = page.title?.trim() ? page.title : crawlUrlPath(page.url);

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, DETAIL_TABS, tab);
    if (!next) return;
    event.preventDefault();
    setTab(next);
    document.getElementById(`${panelId}-${next}-tab`)?.focus();
  }

  return (
    <div className="crawl-drawer" data-open="true">
      <button
        type="button"
        className="crawl-drawer__backdrop"
        onClick={onClose}
        aria-label={labels.close}
        tabIndex={-1}
      />
      <aside className="crawl-drawer__panel" role="dialog" aria-labelledby={`${panelId}-title`}>
        <header className="crawl-drawer__head">
          <div className="crawl-drawer__identity">
            <h2 id={`${panelId}-title`} className="crawl-drawer__title">
              {title}
            </h2>
            <p className="crawl-drawer__url" title={page.url}>
              {crawlUrlPath(page.url)}
            </p>
          </div>
          <div className="crawl-drawer__actions">
            {externalUrl ? (
              <a
                className="result-icon-button"
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={labels.openPage}
                title={labels.openPage}
              >
                <ArrowSquareOutIcon size={16} weight="regular" aria-hidden="true" />
              </a>
            ) : null}
            <button
              ref={closeRef}
              type="button"
              className="result-icon-button"
              onClick={onClose}
              aria-label={labels.close}
              title={labels.close}
            >
              <XIcon size={16} weight="regular" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div role="tablist" aria-label={labels.title} className="crawl-drawer__tabs">
          {DETAIL_TABS.map((value) => (
            <button
              key={value}
              id={`${panelId}-${value}-tab`}
              type="button"
              role="tab"
              aria-selected={tab === value}
              aria-controls={`${panelId}-${value}-panel`}
              tabIndex={tab === value ? 0 : -1}
              className="crawl-drawer__tab"
              onClick={() => setTab(value)}
              onKeyDown={handleTabKeyDown}
            >
              {labels.views[value]}
            </button>
          ))}
        </div>

        <div className="crawl-drawer__body">
          {loading ? (
            <p className="crawl-drawer__muted" role="status">
              {labels.loadingPage}
            </p>
          ) : error ? (
            <div className="crawl-drawer__error" role="alert">
              <p>{error}</p>
              {page.status === "completed" ? (
                <button
                  type="button"
                  className="button-secondary button--small"
                  onClick={() => setAttempt((current) => current + 1)}
                >
                  {labels.retryLoad}
                </button>
              ) : null}
            </div>
          ) : (
            <CrawlPageDetailViews page={page} detail={detail} tab={tab} panelId={panelId} />
          )}
          {page.status === "queued" ? (
            <p className="crawl-drawer__notice">{labels.queuedNote}</p>
          ) : null}
          {page.status === "skipped" ? (
            <p className="crawl-drawer__notice">
              {labels.skippedNote}
              {page.error ? ` ${page.error}` : ""}
            </p>
          ) : null}
          {page.status === "failed" ? (
            <p className="crawl-drawer__notice crawl-drawer__notice--error" role="alert">
              {page.error ?? labels.failedNote}
            </p>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
