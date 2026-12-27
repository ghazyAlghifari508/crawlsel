import { copy } from "~/config/copy";
import { HistoryPageHeader } from "./history-page-header";
import { HistoryTableSkeleton } from "./history-table";

/** Loading preserves the History page hierarchy with restrained table skeletons. */
export function HistoryPending() {
  return (
    <section className="history-page">
      <HistoryPageHeader />
      <div className="history" role="status" aria-live="polite" aria-busy="true">
        <span className="visually-hidden">{copy.history.loading}</span>
        <div className="history-filters" aria-hidden="true">
          <span className="history-skeleton history-skeleton--search" />
          <span className="history-skeleton history-skeleton--select" />
          <span className="history-skeleton history-skeleton--select" />
          <span className="history-skeleton history-skeleton--select" />
        </div>
        <HistoryTableSkeleton />
      </div>
    </section>
  );
}
