import { type ReactNode, useEffect, useRef } from "react";
import { copy } from "~/config/copy";
import type { HistorySelectionController } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import type { DeleteRequest } from "./delete-dialog";
import { HistoryRow } from "./history-row";

const SKELETON_ROW_IDS = ["skeleton-1", "skeleton-2", "skeleton-3", "skeleton-4", "skeleton-5"];

function HistoryTableHead({
  selectable,
  allSelected,
  someSelected,
  onToggleAll,
}: {
  selectable: boolean;
  allSelected: boolean;
  someSelected: boolean;
  onToggleAll: () => void;
}) {
  const checkboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (checkboxRef.current) checkboxRef.current.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <thead>
      <tr>
        <th scope="col" className="history-table__col-check">
          <input
            ref={checkboxRef}
            type="checkbox"
            checked={selectable && allSelected}
            disabled={!selectable}
            onChange={onToggleAll}
            aria-label={copy.history.selectPage}
            className="history-table__check"
          />
        </th>
        <th scope="col" className="history-table__col-website">
          {copy.history.columnWebsite}
        </th>
        <th scope="col" className="history-table__col-mode">
          {copy.history.columnMode}
        </th>
        <th scope="col" className="history-table__col-status">
          {copy.history.columnStatus}
        </th>
        <th scope="col" className="history-table__col-date">
          {copy.history.columnDate}
        </th>
        <th scope="col" className="history-table__col-actions">
          {copy.history.columnActions}
        </th>
      </tr>
    </thead>
  );
}

export function HistoryTable({
  items,
  selection,
  onDelete,
  empty,
}: {
  items: ScrapeHistoryItem[];
  selection: HistorySelectionController;
  onDelete: (request: DeleteRequest) => void;
  empty?: ReactNode;
}) {
  const pageIds = items.map((item) => item.id);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selection.ids.has(id));
  const someSelected = pageIds.some((id) => selection.ids.has(id)) && !allSelected;
  const hasEmpty = Boolean(empty);

  return (
    <div className="history-table-surface">
      <table className={hasEmpty ? "history-table history-table--empty" : "history-table"}>
        <HistoryTableHead
          selectable={pageIds.length > 0 && !hasEmpty}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleAll={() => selection.setPageSelection(pageIds, !allSelected)}
        />
        {items.length > 0 ? (
          <tbody>
            {items.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                checked={selection.ids.has(item.id)}
                onToggle={() => selection.toggle(item.id)}
                onDelete={() =>
                  onDelete({
                    kind: "single",
                    id: item.id,
                    label: item.title?.trim() || item.domain,
                  })
                }
              />
            ))}
          </tbody>
        ) : null}
      </table>
      {empty ? <div className="history-table-empty">{empty}</div> : null}
    </div>
  );
}

export function HistoryTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="history-table-surface" aria-hidden="true">
      <table className="history-table history-table--skeleton">
        <HistoryTableHead
          selectable={false}
          allSelected={false}
          someSelected={false}
          onToggleAll={() => undefined}
        />
        <tbody>
          {SKELETON_ROW_IDS.slice(0, rows).map((rowId) => (
            <tr key={rowId} className="history-table__row">
              <td className="history-table__check-cell">
                <span className="history-skeleton history-skeleton--check" />
              </td>
              <td className="history-table__website">
                <div className="history-table__website-main">
                  <span className="history-skeleton history-skeleton--icon" />
                  <span className="history-table__website-copy">
                    <span className="history-skeleton history-skeleton--title" />
                    <span className="history-skeleton history-skeleton--domain" />
                  </span>
                </div>
              </td>
              <td className="history-table__mode">
                <span className="history-skeleton history-skeleton--text" />
              </td>
              <td className="history-table__status">
                <span className="history-skeleton history-skeleton--text history-skeleton--short" />
              </td>
              <td className="history-table__date">
                <span className="history-skeleton history-skeleton--text" />
              </td>
              <td className="history-table__actions">
                <div className="history-table__actions-wrap">
                  <span className="history-skeleton history-skeleton--action" />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
