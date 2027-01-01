import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useSearchDraft } from "~/components/ui/use-search-draft";
import { copy } from "~/config/copy";
import {
  parseScrapeHistorySearch,
  SCRAPE_HISTORY_SEARCH_DEBOUNCE_MS,
  SCRAPE_HISTORY_SORTS,
  SCRAPE_HISTORY_STATUS_GROUPS,
  type ScrapeHistorySearch,
  type ScrapeHistoryStatusGroup,
} from "~/features/scrape/types/history";
import { scrapeModeCompactLabel, scrapeModeLabel } from "~/features/scrape/types/modes";
import type { ScrapeMode } from "~/features/scrape/types/status";

const MODE_OPTIONS: ReadonlyArray<{ mode: ScrapeMode; label: string }> = [
  { mode: "html", label: scrapeModeCompactLabel("html") },
  { mode: "design", label: scrapeModeCompactLabel("design") },
  { mode: "images", label: scrapeModeCompactLabel("images") },
  { mode: "crawl", label: scrapeModeLabel("crawl") },
];

const STATUS_LABELS: Record<ScrapeHistoryStatusGroup, string> = {
  processing: copy.history.processing,
  completed: copy.history.completed,
  failed: copy.history.failed,
};

const SORT_LABELS: Record<ScrapeHistorySearch["sort"], string> = {
  newest: copy.history.newestFirst,
  oldest: copy.history.oldestFirst,
};

export function HistoryFilters({
  search,
  onChange,
  disabled = false,
}: {
  search: ScrapeHistorySearch;
  onChange: (next: ScrapeHistorySearch) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useSearchDraft(
    search.q,
    (q) => onChange(parseScrapeHistorySearch({ ...search, q, page: 1 })),
    SCRAPE_HISTORY_SEARCH_DEBOUNCE_MS,
  );

  return (
    <div className="history-filters">
      <div className="history-filters__search">
        <label htmlFor="history-search" className="visually-hidden">
          {copy.history.searchLabel}
        </label>
        <MagnifyingGlassIcon size={16} aria-hidden="true" className="history-filters__icon" />
        <input
          id="history-search"
          type="search"
          className="field"
          value={draft}
          placeholder={copy.history.searchPlaceholder}
          onChange={(event) => setDraft(event.currentTarget.value)}
          disabled={disabled}
          autoComplete="off"
        />
      </div>
      <label className="history-filters__select">
        <span className="visually-hidden">{copy.history.modeFilter}</span>
        <select
          className="field"
          value={search.mode ?? ""}
          disabled={disabled}
          onChange={(event) =>
            onChange(
              parseScrapeHistorySearch({
                ...search,
                mode: event.currentTarget.value || undefined,
                page: 1,
              }),
            )
          }
        >
          <option value="">{copy.history.anyMode}</option>
          {MODE_OPTIONS.map((option) => (
            <option key={option.mode} value={option.mode}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="history-filters__select">
        <span className="visually-hidden">{copy.history.statusFilter}</span>
        <select
          className="field"
          value={search.status ?? ""}
          disabled={disabled}
          onChange={(event) =>
            onChange(
              parseScrapeHistorySearch({
                ...search,
                status: event.currentTarget.value || undefined,
                page: 1,
              }),
            )
          }
        >
          <option value="">{copy.history.anyStatus}</option>
          {SCRAPE_HISTORY_STATUS_GROUPS.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <label className="history-filters__select">
        <span className="visually-hidden">{copy.history.sortFilter}</span>
        <select
          className="field"
          value={search.sort}
          disabled={disabled}
          onChange={(event) =>
            onChange(
              parseScrapeHistorySearch({
                ...search,
                sort: event.currentTarget.value,
                page: 1,
              }),
            )
          }
        >
          {SCRAPE_HISTORY_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
