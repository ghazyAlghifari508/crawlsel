import { Link, useRouter } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { Notice } from "../shared/notice";
import { HistoryPageHeader } from "./history-page-header";

/** History data-loading failure: actionable copy, never an empty-history claim. */
export function HistoryError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <section className="history-page workspace-page">
      <HistoryPageHeader />
      <div className="history">
        <div className="history-error">
          <Notice tone="error" title={copy.history.loadErrorTitle}>
            {copy.history.loadErrorBody}
          </Notice>
          <div className="route-state__actions">
            <button
              type="button"
              className="button-secondary"
              onClick={() => {
                onRetry();
                void router.invalidate();
              }}
            >
              {copy.history.retry}
            </button>
            <Link to="/scrape" className="button-ghost">
              {copy.auth.signIn.backToWorkspace}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
