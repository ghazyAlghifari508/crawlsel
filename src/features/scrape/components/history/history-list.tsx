import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import type { HistorySelectionController } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import {
  type DeleteRequest,
  historyPageRange,
  historyTotalPages,
  isHistoryFiltered,
  parseScrapeHistorySearch,
  SCRAPE_HISTORY_PAGE_SIZES,
  type ScrapeHistorySearch,
} from "~/features/scrape/types/history";
import { DeleteDialog } from "./delete-dialog";
import { HistoryEmptyIllustration } from "./history-empty-illustration";
import { HistoryFilters } from "./history-filters";
import { HistoryTable } from "./history-table";

export interface HistoryListProps {
  search: ScrapeHistorySearch;
  items: ScrapeHistoryItem[];
  total: number;
  hasHistory: boolean;
  selection: HistorySelectionController;
  loading?: boolean;
  onSearchChange: (next: ScrapeHistorySearch) => void;
  onSelectFiltered: () => void;
  onDelete: (request: DeleteRequest) => void;
  deleteRequest: DeleteRequest | null;
  deleting: boolean;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  message: { text: string; tone: "info" | "error" } | null;
  preparing: boolean;
}

export function HistoryList(props: HistoryListProps) {
  const { search, items, total, hasHistory, selection, loading = false } = props;
  const totalPages = historyTotalPages(total, search.pageSize);
  const range = historyPageRange(search.page, search.pageSize, total);
  const filtered = isHistoryFiltered(search);
  const firstTimeEmpty = !hasHistory;
  const filteredEmpty = hasHistory && items.length === 0 && filtered;

  function clearFilters() {
    props.onSearchChange(
      parseScrapeHistorySearch({ sort: search.sort, pageSize: search.pageSize }),
    );
  }

  const emptyContent = firstTimeEmpty ? (
    <EmptyState>
      <EmptyStateMedia>
        <HistoryEmptyIllustration />
      </EmptyStateMedia>
      <EmptyStateTitle>{copy.history.empty}</EmptyStateTitle>
      <EmptyStateDescription>{copy.history.emptyBody}</EmptyStateDescription>
      <EmptyStateActions>
        <Link to="/scrape" className="button-primary">
          {copy.history.start}
        </Link>
      </EmptyStateActions>
    </EmptyState>
  ) : filteredEmpty ? (
    <EmptyState>
      <EmptyStateMedia>
        <span className="empty-state__icon">
          <MagnifyingGlassIcon size={18} aria-hidden="true" />
        </span>
      </EmptyStateMedia>
      <EmptyStateTitle>{copy.history.filteredEmpty}</EmptyStateTitle>
      <EmptyStateDescription>{copy.history.filteredEmptyBody}</EmptyStateDescription>
      <EmptyStateActions>
        <button type="button" className="button-secondary" onClick={clearFilters}>
          {copy.history.clearFilters}
        </button>
      </EmptyStateActions>
    </EmptyState>
  ) : undefined;

  return (
    <div className="history" aria-busy={loading}>
      <HistoryFilters search={search} onChange={props.onSearchChange} disabled={firstTimeEmpty} />
      {props.message ? (
        <p
          className={`notice notice--${props.message.tone}`}
          role={props.message.tone === "error" ? "alert" : "status"}
        >
          {props.message.text}
        </p>
      ) : null}
      <HistoryTable
        items={items}
        selection={selection}
        onDelete={props.onDelete}
        empty={emptyContent}
      />
      {items.length > 0 ? (
        <div className="history-footer">
          <div className="history-footer__meta">
            <p className="history-footer__count">
              {range.start}–{range.end} of {total}
            </p>
            {filtered ? (
              <button
                type="button"
                className="button-ghost button--small"
                onClick={props.onSelectFiltered}
                disabled={props.preparing}
                aria-busy={props.preparing}
              >
                {copy.history.selectFiltered} ({total})
              </button>
            ) : null}
          </div>
          <div className="history-footer__pagination">
            <label className="history-footer__size">
              <span className="visually-hidden">{copy.history.pageSize}</span>
              <select
                className="field"
                value={search.pageSize}
                onChange={(event) =>
                  props.onSearchChange(
                    parseScrapeHistorySearch({
                      ...search,
                      pageSize: Number(event.currentTarget.value),
                      page: 1,
                    }),
                  )
                }
              >
                {SCRAPE_HISTORY_PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {copy.history.perPage(size)}
                  </option>
                ))}
              </select>
            </label>
            <nav className="history-pagination" aria-label={copy.history.pagesLabel}>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={() => props.onSearchChange({ ...search, page: search.page - 1 })}
                disabled={search.page <= 1}
              >
                {copy.history.previous}
              </button>
              <p>
                Page {search.page} of {Math.max(1, totalPages)}
              </p>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={() => props.onSearchChange({ ...search, page: search.page + 1 })}
                disabled={search.page >= totalPages}
              >
                {copy.history.next}
              </button>
            </nav>
          </div>
        </div>
      ) : null}
      {selection.count > 0 || selection.notice ? (
        <div className="selection-bar" role="status">
          <p>
            {selection.count} {copy.history.selected}
            {selection.truncated ? " (selection truncated)" : ""}
            {selection.notice ? ` · ${selection.notice}` : ""}
          </p>
          <div className="selection-bar__actions">
            <button type="button" className="button-ghost" onClick={selection.clear}>
              {copy.history.clearSelection}
            </button>
            <button
              type="button"
              className="button-destructive"
              onClick={() =>
                props.onDelete({ kind: "bulk", count: selection.count, ids: [...selection.ids] })
              }
            >
              {copy.history.deleteSelected}
            </button>
          </div>
        </div>
      ) : null}
      <DeleteDialog
        request={props.deleteRequest}
        deleting={props.deleting}
        onCancel={props.onCancelDelete}
        onConfirm={props.onConfirmDelete}
      />
    </div>
  );
}
