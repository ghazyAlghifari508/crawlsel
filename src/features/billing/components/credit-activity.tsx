import { EmptyState, EmptyStateDescription } from "~/components/ui/empty-state";
import type { BillingPageResult } from "~/features/billing/pagination";
import { loadCreditActivityPage } from "~/features/billing/services/server-fn";
import type { CreditLedgerItem } from "~/features/billing/types";
import { describeCreditActivity, formatUtcTimestamp } from "./billing-display";
import { BillingPagination } from "./billing-pagination";
import { useBillingPage } from "./use-billing-page";

export function CreditActivity({ initial }: { initial: BillingPageResult<CreditLedgerItem> }) {
  const { result, pending, goTo, retry } = useBillingPage(initial, loadCreditActivityPage);
  return (
    <section className="settings-section" aria-labelledby="credit-activity-heading">
      <h2 id="credit-activity-heading" className="settings-section__title">
        Credit activity
      </h2>
      {result.kind !== "ready" ? (
        <div role="alert" className="settings-section__head">
          <p>
            {result.kind === "unauthenticated"
              ? "Your session expired."
              : "Could not load credit activity."}
          </p>
          <div>
            <button
              type="button"
              className="button-secondary button--small"
              disabled={pending}
              onClick={() => void retry()}
            >
              {pending ? "Loading…" : "Try again"}
            </button>
          </div>
        </div>
      ) : result.data.items.length === 0 ? (
        <EmptyState variant="compact">
          <EmptyStateDescription>No credit activity yet</EmptyStateDescription>
        </EmptyState>
      ) : (
        <>
          <div className="billing-table-wrap" aria-busy={pending}>
            <table className="billing-table" aria-labelledby="credit-activity-heading">
              <caption className="visually-hidden">
                Credit changes within each entry’s billing period.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Activity</th>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">Credits</th>
                </tr>
              </thead>
              <tbody>
                {result.data.items.map((item) => {
                  const activity = describeCreditActivity(item);
                  return (
                    <tr key={item.id}>
                      <td>
                        <strong>{activity.title}</strong>
                        <div className="billing-table__detail">
                          {item.scrapeDomain ? `${item.scrapeDomain} · ` : ""}
                          {item.reason}
                        </div>
                      </td>
                      <td>
                        <time dateTime={item.createdAt}>{formatUtcTimestamp(item.createdAt)}</time>
                      </td>
                      <td>{activity.credits}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <BillingPagination
            page={result.data}
            pending={pending}
            onPageChange={(page) => void goTo(page)}
            label="Credit activity pages"
          />
        </>
      )}
    </section>
  );
}
