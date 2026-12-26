import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import type { HistorySelectionController } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import {
  historyPageRange,
  historyTotalPages,
  isHistoryFiltered,
  parseScrapeHistorySearch,
  type ScrapeHistorySearch,
} from "~/features/scrape/types/history";
import { DeleteDialog, type DeleteRequest } from "./delete-dialog";
import { HistoryFilters } from "./history-filters";
import { HistoryRow } from "./history-row";

export interface HistoryListProps {
  search: ScrapeHistorySearch;
  items: ScrapeHistoryItem[];
  total: number;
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
  const { search, items, total, selection, loading = false } = props;
  const totalPages = historyTotalPages(total, search.pageSize);
  const range = historyPageRange(search.page, search.pageSize, total);
  const filtered = isHistoryFiltered(search);
  const pageIds = items.map((item) => item.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selection.ids.has(id));

  if (total === 0 && !filtered) {
    return (
      <div className="history-empty">
        <h2 className="history-empty__title">{copy.history.empty}</h2>
        <p className="type-body">{copy.history.emptyBody}</p>
        <Link to="/scrape" className="button-primary">
          {copy.history.start}
        </Link>
      </div>
    );
  }

  return (
    <div className="history" aria-busy={loading}>
      <HistoryFilters search={search} onChange={props.onSearchChange} />
      {props.message ? (
        <p
          className={`notice notice--${props.message.tone}`}
          role={props.message.tone === "error" ? "alert" : "status"}
        >
          {props.message.text}
        </p>
      ) : null}
      {items.length === 0 ? (
        <div className="history-empty">
          <h2 className="history-empty__title">{copy.history.filteredEmpty}</h2>
          <p className="type-body">{copy.history.filteredEmptyBody}</p>
          {filtered ? (
            <button
              type="button"
              className="button-secondary"
              onClick={() =>
                props.onSearchChange(
                  parseScrapeHistorySearch({ sort: search.sort, pageSize: search.pageSize }),
                )
              }
            >
              {copy.history.clearFilters}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="history-toolbar">
            <label className="history-toolbar__select">
              <input
                type="checkbox"
                checked={allOnPageSelected}
                onChange={() => selection.setPageSelection(pageIds, !allOnPageSelected)}
              />
              {copy.history.selectPage}
            </label>
            {filtered ? (
              <button
                type="button"
                className="button-ghost"
                onClick={props.onSelectFiltered}
                disabled={props.preparing}
              >
                {copy.history.selectFiltered} ({total})
              </button>
            ) : null}
            <p className="history-toolbar__count">
              {loading ? copy.history.loading : `${range.start}–${range.end} of ${total}`}
            </p>
          </div>
          <div className="history-columns" aria-hidden="true">
            <span />
            <span>{copy.history.columnExtraction}</span>
            <span>{copy.history.columnMode}</span>
            <span>{copy.history.columnStatus}</span>
            <span>{copy.history.columnCreated}</span>
            <span />
          </div>
          <ul className="history-list">
            {items.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                checked={selection.ids.has(item.id)}
                onToggle={() => selection.toggle(item.id)}
                onDelete={() =>
                  props.onDelete({
                    kind: "single",
                    id: item.id,
                    label: item.title ?? item.domain,
                  })
                }
              />
            ))}
          </ul>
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
                  className="button-primary"
                  onClick={() => props.onDelete({ kind: "bulk", count: selection.count })}
                >
                  {copy.history.deleteSelected}
                </button>
              </div>
            </div>
          ) : null}
          <nav className="pagination" aria-label="History pages">
            <button
              type="button"
              className="button-secondary"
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
              className="button-secondary"
              onClick={() => props.onSearchChange({ ...search, page: search.page + 1 })}
              disabled={search.page >= totalPages}
            >
              {copy.history.next}
            </button>
          </nav>
        </>
      )}
      <DeleteDialog
        request={props.deleteRequest}
        deleting={props.deleting}
        onCancel={props.onCancelDelete}
        onConfirm={props.onConfirmDelete}
      />
    </div>
  );
}
