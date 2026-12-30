import { Link } from "@tanstack/react-router";
import { creditBalancePercent, effectiveCreditAllocation } from "~/features/billing/credit-balance";
import type { AccountBillingData } from "~/features/billing/types";
import { describeSubscriptionMetadata, formatBillingDate } from "./billing-display";
import { CreditActivity } from "./credit-activity";
import { PaymentHistory } from "./payment-history";

export function BillingView({
  data,
  returnedOrderId,
}: {
  data: AccountBillingData;
  returnedOrderId?: string;
}) {
  const { billing } = data;
  const active = billing.activePeriod;
  const total = effectiveCreditAllocation(active);
  const available = active.availableCredits;
  const showProgressBar = total > 0 && available <= total;
  const subscription = describeSubscriptionMetadata(active);
  const scheduled = billing.scheduledPeriod;
  const periodStart = formatBillingDate(active.periodStart);
  const periodEnd = formatBillingDate(active.periodEnd);
  const valueText = `${available.toLocaleString("en-US")} / ${total.toLocaleString("en-US")} credits remaining`;

  return (
    <div className="billing-console workspace-page">
      <header className="billing-console__header">
        <h1 className="billing-console__title">Billing</h1>
      </header>

      <div className="billing-console__sections">
        <section className="billing-block" aria-labelledby="subscription-heading">
          <h2 id="subscription-heading" className="billing-block__title">
            Your subscription
          </h2>

          <div className="billing-subscription-grid">
            <section className="billing-panel" aria-labelledby="current-plan-label">
              <div className="billing-panel__body-spacer">
                <p id="current-plan-label" className="billing-panel__label">
                  Current plan
                </p>
                <p className="billing-plan-panel__name">{active.planName}</p>
                {subscription.accessLine ? (
                  <p className="billing-plan-panel__meta">{subscription.accessLine}</p>
                ) : null}

                {billing.previousPaidPeriod || scheduled || billing.pendingCheckoutOrderId ? (
                  <div className="billing-plan-panel__notes">
                    {billing.previousPaidPeriod ? (
                      <p className="billing-plan-panel__note">
                        {billing.previousPaidPeriod.planName} expired{" "}
                        {formatBillingDate(billing.previousPaidPeriod.periodEnd)}.
                      </p>
                    ) : null}
                    {scheduled ? (
                      <p className="billing-plan-panel__note">
                        Scheduled next period: {scheduled.planName}, starts{" "}
                        {formatBillingDate(scheduled.periodStart)} with{" "}
                        {scheduled.allocatedCredits.toLocaleString("en-US")} credits.
                      </p>
                    ) : null}
                    {billing.pendingCheckoutOrderId ? (
                      <p className="billing-plan-panel__note">
                        Payment pending. Review payment history below.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="billing-panel__footer">
                <dl className="billing-plan-panel__facts">
                  {subscription.facts.map((fact) => (
                    <div key={fact.label} className="billing-plan-panel__fact">
                      <dt>{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </div>
                  ))}
                </dl>
                <Link className="button-secondary billing-plan-panel__action" to="/pricing">
                  {active.plan === "free" ? "Compare plans" : "Manage plan"}
                </Link>
              </div>
            </section>

            <section className="billing-panel" aria-labelledby="available-credits-label">
              <div className="billing-panel__body-spacer">
                <p id="available-credits-label" className="billing-panel__label">
                  Available credits
                </p>
                <p className="billing-usage-panel__balance">
                  <span className="billing-usage-panel__available">
                    {available.toLocaleString("en-US")}
                  </span>
                  <span className="billing-usage-panel__total">
                    / {total.toLocaleString("en-US")}
                  </span>
                </p>

                {showProgressBar ? (
                  <div
                    className="billing-usage-panel__meter"
                    role="progressbar"
                    aria-label="Available credits"
                    aria-valuemin={0}
                    aria-valuemax={total}
                    aria-valuenow={available}
                    aria-valuetext={valueText}
                  >
                    <span
                      className="billing-usage-panel__meter-fill"
                      style={{ width: `${creditBalancePercent(available, total)}%` }}
                    />
                  </div>
                ) : available > total ? (
                  <p className="billing-usage-panel__period">
                    Available balance exceeds the current base allocation.
                  </p>
                ) : null}

                <div className="billing-usage-panel__stats">
                  <span>{active.consumedCredits.toLocaleString("en-US")} used</span>
                  <span>{active.reservedCredits.toLocaleString("en-US")} reserved</span>
                </div>

                {periodStart && periodEnd ? (
                  <p className="billing-usage-panel__period">
                    Credit period: {periodStart} – {periodEnd} (UTC) · Unused credits expire at
                    period end.
                  </p>
                ) : null}

                {active.adjustedCredits !== 0 ? (
                  <p className="billing-usage-panel__period">
                    Includes{" "}
                    {active.adjustedCredits.toLocaleString("en-US", { signDisplay: "exceptZero" })}{" "}
                    credit adjustments.
                  </p>
                ) : null}
              </div>

              <div className="billing-panel__footer">
                <dl className="billing-usage-panel__limits">
                  <div className="billing-usage-panel__limit">
                    <dt>Concurrent jobs</dt>
                    <dd>
                      {billing.activeJobsCount} / {active.concurrentJobsLimit}
                    </dd>
                  </div>
                  <div className="billing-usage-panel__limit">
                    <dt>Pages per crawl</dt>
                    <dd>{active.maxPagesPerCrawl}</dd>
                  </div>
                </dl>
              </div>
            </section>
          </div>
        </section>

        <CreditActivity initial={data.activity} />

        <PaymentHistory
          initial={data.orders}
          payments={data.payments}
          highlightedOrder={data.highlightedOrder}
          returnedOrderId={returnedOrderId}
        />
      </div>
    </div>
  );
}
