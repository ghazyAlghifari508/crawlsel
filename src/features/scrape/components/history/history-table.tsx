import { type ReactNode, useEffect, useRef } from "react";
import { copy } from "~/config/copy";
import type { HistorySelectionController } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import type { DeleteRequest } from "~/features/scrape/types/history";
import { HistoryRow } from "./history-row";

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
