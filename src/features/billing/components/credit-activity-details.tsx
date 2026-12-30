import type { CreditActivityItem } from "~/features/billing/types";
import {
  describeActivityState,
  formatSignedCredits,
  formatUtcTimestamp,
  LEDGER_EVENT_LABELS,
} from "./billing-display";

function formatEntryDelta(entry: CreditActivityItem["entries"][number]): string {
  if (entry.entryType === "consumption") {
    return `${entry.amount.toLocaleString("en-US")} consumed`;
  }
  if (entry.entryType === "reservation") {
    return `${entry.amount.toLocaleString("en-US")} reserved`;
  }
  if (entry.entryType === "release") {
    return `${entry.amount.toLocaleString("en-US")} returned`;
  }
  return formatSignedCredits(entry.availableDelta);
}

export function CreditActivityDetails({ item }: { item: CreditActivityItem }) {
  const isCorrelatedExtraction = item.correlated && item.kind === "extraction";
  const finalCostLabel =
    item.finalCreditCost === null
      ? "Pending settlement"
      : item.finalCreditCost.toLocaleString("en-US");

  return (
    <div className="billing-detail-panel">
      <div className="billing-detail-panel__head">
        <h3 className="billing-detail-panel__title">Transaction details</h3>
        <span className="billing-detail-panel__state">{describeActivityState(item.state)}</span>
      </div>

      {isCorrelatedExtraction ? (
        <dl className="billing-detail-list">
          <div className="billing-detail-list__row">
            <dt>Reserved credits</dt>
            <dd>{item.reservedCredits.toLocaleString("en-US")}</dd>
          </div>
          <div className="billing-detail-list__row">
            <dt>Consumed credits</dt>
            <dd>{item.consumedCredits.toLocaleString("en-US")}</dd>
          </div>
          <div className="billing-detail-list__row">
            <dt>Returned credits</dt>
            <dd>{item.returnedCredits.toLocaleString("en-US")}</dd>
          </div>
          <div className="billing-detail-list__row billing-detail-list__row--total">
            <dt>Final credit cost</dt>
            <dd>{finalCostLabel}</dd>
          </div>
        </dl>
      ) : (
        <dl className="billing-detail-list">
          <div className="billing-detail-list__row">
            <dt>
              {item.state === "legacy_consumed"
                ? "Consumed credits"
                : item.state === "legacy_released"
                  ? "Returned credits"
                  : item.state === "pending"
                    ? "Reserved credits"
                    : "Available change"}
            </dt>
            <dd>
              {item.state === "legacy_consumed"
                ? item.consumedCredits.toLocaleString("en-US")
                : item.state === "legacy_released"
                  ? item.returnedCredits.toLocaleString("en-US")
                  : item.state === "pending"
                    ? item.reservedCredits.toLocaleString("en-US")
                    : formatSignedCredits(item.netAvailableDelta)}
            </dd>
          </div>
          {item.primaryReason ? (
            <div className="billing-detail-list__row">
              <dt>Description</dt>
              <dd>{item.primaryReason}</dd>
            </div>
          ) : null}
        </dl>
      )}

      <div className="billing-detail-meta">
        {item.returnedToClosedPeriod ? (
          <p className="billing-detail-meta__row">
            Unused credits were returned to a closed billing period and did not increase the active
            balance.
          </p>
        ) : null}
        {item.kind === "allocation" &&
        item.billingPeriodPlan !== "free" &&
        !item.billingPeriodPaymentBacked ? (
          <p className="billing-detail-meta__row">
            Manual grant — not associated with a payment order.
          </p>
        ) : null}
        {item.state === "legacy_consumed" ? (
          <p className="billing-detail-meta__row">
            Uncorrelated historical entry without a linked reservation record.
          </p>
        ) : null}
        {item.state === "legacy_released" ? (
          <p className="billing-detail-meta__row">
            Uncorrelated historical return entry without a linked reservation record.
          </p>
        ) : null}
        {item.scrapeReference ? (
          <p className="billing-detail-meta__row">Extraction ID: {item.scrapeReference}</p>
        ) : null}
      </div>

      {item.entries.length > 0 ? (
        <ul className="billing-detail-events" aria-label="Accounting events">
          {item.entries.map((entry) => (
            <li key={entry.id}>
              <span>
                {LEDGER_EVENT_LABELS[entry.entryType]} · {formatEntryDelta(entry)}
              </span>
              <time dateTime={entry.createdAt}>{formatUtcTimestamp(entry.createdAt)} UTC</time>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
