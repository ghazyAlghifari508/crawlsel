import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { EmptyState, EmptyStateActions, EmptyStateDescription } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { crawlUrlPath } from "~/features/scrape/utils/crawl/url-label";
import { crawlStatusText } from "./crawl-page-status";

type StatusFilter = CrawlPageSummary["status"] | "all";

/**
 * Compact, scannable page inventory: one row per persisted page, searchable by
 * title, URL, or path, filterable by crawl status, and opening the shared page
 * detail drawer. This is also the accessible alternative to the canvas.
 */
export function CrawlPagesTable({
  pages,
  rootId,
  onOpen,
}: {
  pages: ReadonlyArray<CrawlPageSummary>;
  rootId: string | null;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return pages.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!search) return true;
      return (
        (row.title ?? "").toLowerCase().includes(search) ||
        row.url.toLowerCase().includes(search) ||
        crawlUrlPath(row.url).toLowerCase().includes(search)
      );
    });
  }, [pages, query, statusFilter]);
  const hasFilter = query.trim().length > 0 || statusFilter !== "all";
  const labels = copy.crawlResult.pages;

  function clearFilters() {
    setQuery("");
    setStatusFilter("all");
  }

  return (
    <div className="crawl-pages">
      <div className="crawl-pages__toolbar">
        <label className="crawl-pages__search">
          <span className="visually-hidden">{labels.searchLabel}</span>
          <MagnifyingGlassIcon size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={labels.searchPlaceholder}
          />
        </label>
        <label className="crawl-pages__filter">
          <span className="visually-hidden">{labels.filterLabel}</span>
          <select
            aria-label={labels.filterLabel}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.currentTarget.value as StatusFilter)}
          >
            <option value="all">{labels.allStatuses}</option>
            <option value="completed">{copy.crawlResult.status.completed}</option>
            <option value="failed">{copy.crawlResult.status.failed}</option>
            <option value="skipped">{copy.crawlResult.status.skipped}</option>
            <option value="queued">{copy.crawlResult.status.queued}</option>
          </select>
        </label>
        <p className="crawl-pages__count" aria-live="polite">
          {labels.count(filtered.length, pages.length)}
        </p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState variant="compact">
          <EmptyStateDescription>{labels.noMatches}</EmptyStateDescription>
          {hasFilter ? (
            <EmptyStateActions>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={clearFilters}
              >
                {labels.clearFilters}
              </button>
            </EmptyStateActions>
          ) : null}
        </EmptyState>
      ) : (
        <div className="crawl-pages__surface">
          <table className="crawl-pages__table">
            <thead>
              <tr>
                <th scope="col">{labels.columnPage}</th>
                <th scope="col" className="crawl-pages__col-status">
                  {labels.columnStatus}
                </th>
                <th scope="col" className="crawl-pages__col-narrow">
                  {labels.columnHttp}
                </th>
                <th scope="col" className="crawl-pages__col-narrow">
                  {labels.columnDepth}
                </th>
                <th scope="col" className="crawl-pages__col-action">
                  <span className="visually-hidden">{labels.columnAction}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const title = row.title?.trim() ? row.title : crawlUrlPath(row.url);
                return (
                  <tr key={row.id} data-crawl-status={row.status}>
                    <td>
                      <button
                        type="button"
                        className="crawl-pages__page"
                        onClick={() => onOpen(row.id)}
                      >
                        <span className="crawl-pages__page-title">{title}</span>
                        <span className="crawl-pages__page-path" title={row.url}>
                          {crawlUrlPath(row.url)}
                          {row.id === rootId ? (
                            <span className="crawl-pages__root"> · {labels.rootLabel}</span>
                          ) : null}
                        </span>
                      </button>
                    </td>
                    <td className={`crawl-pages__status crawl-pages__status--${row.status}`}>
                      {crawlStatusText(row.status)}
                    </td>
                    <td className="crawl-pages__num">{row.httpStatus ?? "—"}</td>
                    <td className="crawl-pages__num">{row.depth}</td>
                    <td className="crawl-pages__col-action">
                      <button
                        type="button"
                        className="button-ghost button--small"
                        onClick={() => onOpen(row.id)}
                        aria-label={labels.detailsFor(title)}
                      >
                        {labels.columnAction}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
