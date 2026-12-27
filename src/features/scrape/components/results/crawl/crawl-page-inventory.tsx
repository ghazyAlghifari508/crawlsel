import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { EmptyState, EmptyStateActions, EmptyStateDescription } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { crawlStatusMark, crawlStatusText } from "./crawl-page-status";

/** Accessible page inventory and alternative navigation for the visual sitemap. */
export function CrawlPageInventory({
  pages,
  selectedId,
  onSelect,
}: {
  pages: ReadonlyArray<CrawlPageSummary>;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CrawlPageSummary["status"] | "all">("all");
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return pages.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!search) return true;
      return (
        (row.title ?? "").toLowerCase().includes(search) || row.url.toLowerCase().includes(search)
      );
    });
  }, [pages, query, statusFilter]);

  function clearFilters(): void {
    setQuery("");
    setStatusFilter("all");
  }

  function moveSelection(direction: 1 | -1): void {
    if (filtered.length === 0) return;
    const index = filtered.findIndex((row) => row.id === selectedId);
    const next =
      filtered[
        (index < 0 ? (direction === 1 ? -1 : 0) : index + direction + filtered.length) %
          filtered.length
      ];
    if (next) onSelect(next.id);
  }

  return (
    <section className="crawl-panel crawl-inventory" aria-labelledby="crawl-inventory-title">
      <h2 id="crawl-inventory-title" className="crawl-panel__title">
        {copy.crawlResult.inventoryTitle}
      </h2>
      <div className="crawl-inventory__toolbar">
        <label className="crawl-inventory__search">
          <span className="visually-hidden">{copy.crawlResult.searchLabel}</span>
          <MagnifyingGlassIcon size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={copy.crawlResult.searchPlaceholder}
          />
        </label>
        <label className="crawl-inventory__filter">
          <span className="visually-hidden">{copy.crawlResult.filterLabel}</span>
          <select
            aria-label={copy.crawlResult.filterLabel}
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.currentTarget.value as CrawlPageSummary["status"] | "all")
            }
          >
            <option value="all">{copy.crawlResult.allStatuses}</option>
            <option value="completed">{copy.crawlResult.status.completed}</option>
            <option value="failed">{copy.crawlResult.status.failed}</option>
            <option value="skipped">{copy.crawlResult.status.skipped}</option>
            <option value="queued">{copy.crawlResult.status.queued}</option>
          </select>
        </label>
      </div>
      {filtered.length === 0 ? (
        <EmptyState variant="compact">
          <EmptyStateDescription>
            {pages.length === 0 ? copy.crawlResult.noPages : copy.crawlResult.noMatches}
          </EmptyStateDescription>
          {pages.length > 0 ? (
            <EmptyStateActions>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={clearFilters}
              >
                {copy.crawlResult.clearFilters}
              </button>
            </EmptyStateActions>
          ) : null}
        </EmptyState>
      ) : (
        <ul
          className="crawl-inventory__list"
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              moveSelection(1);
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              moveSelection(-1);
            }
          }}
        >
          {filtered.map((row) => {
            const active = selectedId === row.id;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  className={
                    active
                      ? "crawl-inventory__item crawl-inventory__item--active"
                      : "crawl-inventory__item"
                  }
                  onClick={() => onSelect(row.id)}
                  aria-pressed={active}
                  aria-current={active ? true : undefined}
                  title={`${row.title ?? row.url}\n${row.url}`}
                >
                  <span className={`crawl-status crawl-status--${row.status}`}>
                    <span aria-hidden="true">{crawlStatusMark(row.status)}</span>
                    <span className="crawl-inventory__item-title">{row.title ?? row.url}</span>
                  </span>
                  <span className="crawl-inventory__item-url">{row.url}</span>
                  <span className="crawl-inventory__item-meta">
                    {crawlStatusText(row.status)}
                    {row.httpStatus ? `, HTTP ${row.httpStatus}` : ""}
                    {`, depth ${row.depth}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
