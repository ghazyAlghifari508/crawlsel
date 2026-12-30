import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { creditBalancePercent, effectiveCreditAllocation } from "~/features/billing/credit-balance";
import type { AccountBillingData } from "~/features/billing/types";
import { formatBillingDate } from "./billing-display";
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
  const remaining = copy.shell.creditsRemaining(available, total);
  const scheduled = billing.scheduledPeriod;
  return (
    <div className="account-page workspace-page">
      <header className="account-page__head">
        <h1 className="account-page__title">Billing</h1>
      </header>
      <div className="account-sections">
        <section className="settings-section" aria-labelledby="current-plan-heading">
          <h2 id="current-plan-heading" className="settings-section__title">
            Current plan
          </h2>
          <div className="settings-section__head settings-section__head--split">
            <div className="billing-plan-detail">
              <p className="billing-plan-name">{active.planName}</p>
              <p className="settings-section__lead">
                {active.plan === "free"
                  ? "Free plan · monthly credits"
                  : "Monthly subscription · manual renewal"}
              </p>
              <p className="settings-section__lead">
                {active.plan === "free" ? "Credit period ends" : "Access until"}{" "}
                {formatBillingDate(active.periodEnd)} (UTC)
              </p>
            </div>
            <Link className="button-primary button--small" to="/pricing">
              {active.plan === "free" ? "Compare plans" : "Manage plan"}
            </Link>
          </div>
          {billing.previousPaidPeriod ? (
            <p className="settings-section__lead">
              {billing.previousPaidPeriod.planName} subscription expired{" "}
              {formatBillingDate(billing.previousPaidPeriod.periodEnd)}.
            </p>
          ) : null}
          {scheduled ? (
            <p className="settings-section__lead">
              Scheduled next period: {scheduled.planName}, starts{" "}
              {formatBillingDate(scheduled.periodStart)} with{" "}
              {scheduled.allocatedCredits.toLocaleString("en-US")} credits.
            </p>
          ) : null}
          {billing.pendingCheckoutOrderId ? (
            <p className="settings-section__lead">Payment pending. Review payment history below.</p>
          ) : null}
        </section>
        <section className="settings-section" aria-labelledby="credits-and-usage-heading">
          <h2 id="credits-and-usage-heading" className="settings-section__title">
            Credits and usage
          </h2>
          <div className="billing-plan-detail">
            <p className="billing-balance">{remaining}</p>
            <div
              className="app-plan__meter billing-credit-meter"
              role="progressbar"
              aria-label="Available credits"
              aria-valuemin={0}
              aria-valuemax={Math.max(total, available, 1)}
              aria-valuenow={available}
              aria-valuetext={remaining}
            >
              <span
                className="app-plan__meter-fill"
                style={{ width: `${creditBalancePercent(available, total)}%` }}
              />
            </div>
            <p className="settings-section__lead">
              {active.consumedCredits.toLocaleString("en-US")} used
              {active.reservedCredits
                ? ` · ${active.reservedCredits.toLocaleString("en-US")} reserved for extractions`
                : ""}
            </p>
            <p className="settings-section__lead">
              {formatBillingDate(active.periodStart)} – {formatBillingDate(active.periodEnd)} (UTC)
              · Unused credits expire at period end.
            </p>
            {active.adjustedCredits !== 0 ? (
              <p className="settings-section__lead">
                Includes{" "}
                {active.adjustedCredits.toLocaleString("en-US", { signDisplay: "exceptZero" })}{" "}
                credit adjustments.
              </p>
            ) : null}
          </div>
          <dl className="settings-list">
            <div className="settings-list__row">
              <dt>Concurrent jobs</dt>
              <dd>
                {billing.activeJobsCount} / {active.concurrentJobsLimit}
              </dd>
            </div>
            <div className="settings-list__row">
              <dt>Pages per crawl</dt>
              <dd>{active.maxPagesPerCrawl}</dd>
            </div>
          </dl>
        </section>
        <CreditActivity initial={data.ledger} />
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
