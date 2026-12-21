import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import { useSearchDraft } from "~/features/scrape/hooks/use-selection-draft";
import {
  SCRAPE_HISTORY_PAGE_SIZES,
  SCRAPE_HISTORY_SORTS,
  SCRAPE_HISTORY_STATUS_GROUPS,
  type ScrapeHistorySearch,
} from "~/features/scrape/types/history";
import { scrapeModeLabel } from "~/features/scrape/types/modes";
import { SCRAPE_MODES } from "~/features/scrape/types/status";

const STATUS_LABELS = {
  processing: copy.history.processing,
  completed: copy.history.completed,
  failed: copy.history.failed,
} as const;

export function HistoryFilters({
  search,
  onChange,
}: {
  search: ScrapeHistorySearch;
  onChange: (next: ScrapeHistorySearch) => void;
}) {
  const [draft, setDraft] = useSearchDraft(search.q, (q) => onChange({ ...search, q, page: 1 }));
  return (
    <div className="history-filters">
      <div className="history-filters__search">
        <label htmlFor="history-search" className="visually-hidden">
          {copy.history.searchLabel}
        </label>
        <MagnifyingGlassIcon size={16} aria-hidden="true" className="history-filters__icon" />
        <input
          id="history-search"
          className="field"
          value={draft}
          placeholder={copy.history.searchPlaceholder}
          onChange={(event) => setDraft(event.currentTarget.value)}
        />
      </div>
      <label className="history-filters__select">
        <span>{copy.history.modeFilter}</span>
        <select
          className="field"
          value={search.mode ?? ""}
          onChange={(event) =>
            onChange({
              ...search,
              mode: (event.currentTarget.value || undefined) as ScrapeHistorySearch["mode"],
              page: 1,
            })
          }
        >
          <option value="">{copy.history.anyMode}</option>
          {SCRAPE_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {scrapeModeLabel(mode)}
            </option>
          ))}
        </select>
      </label>
      <label className="history-filters__select">
        <span>{copy.history.statusFilter}</span>
        <select
          className="field"
          value={search.status ?? ""}
          onChange={(event) =>
            onChange({
              ...search,
              status: (event.currentTarget.value || undefined) as ScrapeHistorySearch["status"],
              page: 1,
            })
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
        <span>{copy.history.sortFilter}</span>
        <select
          className="field"
          value={search.sort}
          onChange={(event) =>
            onChange({
              ...search,
              sort: event.currentTarget.value as ScrapeHistorySearch["sort"],
              page: 1,
            })
          }
        >
          {SCRAPE_HISTORY_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {sort === "newest" ? "Newest first" : "Oldest first"}
            </option>
          ))}
        </select>
      </label>
      <label className="history-filters__select">
        <span>{copy.history.pageSize}</span>
        <select
          className="field"
          value={search.pageSize}
          onChange={(event) =>
            onChange({
              ...search,
              pageSize: Number(event.currentTarget.value) as ScrapeHistorySearch["pageSize"],
              page: 1,
            })
          }
        >
          {SCRAPE_HISTORY_PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
