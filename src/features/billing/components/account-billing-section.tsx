import { CircleNotchIcon } from "@phosphor-icons/react";
import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import { formatIdr } from "~/features/billing/catalog";
import type {
  AccountBillingData,
  CreditLedgerEntryType,
  PaymentOrderSummary,
} from "~/features/billing/types";
import {
  launchSnapCheckout,
  PaymentClientError,
  syncPaymentOrder,
} from "~/features/payments/client";
import { Notice } from "~/features/scrape/components/shared/notice";

export interface AccountBillingSectionProps {
  data: AccountBillingData;
  highlightOrderId?: string | null;
}

function formatUtcTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  });
}

function formatLedgerType(type: CreditLedgerEntryType): string {
  if (type === "allocation") return "Monthly allocation";
  if (type === "reservation") return "Job reservation";
  if (type === "consumption") return "Credits consumed";
  if (type === "release") return "Unused release";
  return "Admin adjustment";
}

function formatPurchaseKind(kind: PaymentOrderSummary["purchaseKind"]): string {
  if (kind === "activation") return "Activation";
  if (kind === "renewal") return "Monthly renewal";
  if (kind === "upgrade") return "Immediate upgrade";
  return "Scheduled downgrade";
}

function formatDeltaSummary(item: AccountBillingData["ledger"][number]): string {
  if (item.entryType === "consumption") {
    return `${item.consumedDelta} used`;
  }
  const sign = item.availableDelta >= 0 ? "+" : "";
  return `${sign}${item.availableDelta.toLocaleString("en-US")} available`;
}

export function AccountBillingSection({ data, highlightOrderId }: AccountBillingSectionProps) {
  const router = useRouter();
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const autoSyncedOrderRef = useRef<string | null>(null);

  const { billing, orders, ledger, payments } = data;
  const active = billing.activePeriod;
  const netGranted = active.allocatedCredits + active.adjustedCredits;

  async function handleSyncOrder(orderId: string) {
    if (syncingOrderId) return;
    setSyncingOrderId(orderId);
    setFeedback(null);
    try {
      const synced = await syncPaymentOrder(orderId);
      setFeedback({
        tone: "info",
        text: `Order ${synced.order.orderId} verified: status is ${synced.order.status}.`,
      });
      await router.invalidate();
    } catch (error) {
      setFeedback({
        tone: "error",
        text:
          error instanceof PaymentClientError
            ? error.message
            : "Could not verify payment status right now.",
      });
    } finally {
      setSyncingOrderId(null);
    }
  }

  useEffect(() => {
    if (!highlightOrderId || !payments.configured) return;
    if (autoSyncedOrderRef.current === highlightOrderId) return;
    const match = orders.find((order) => order.orderId === highlightOrderId);
    if (match?.status !== "pending") return;

    autoSyncedOrderRef.current = highlightOrderId;
    void syncPaymentOrder(highlightOrderId)
      .then((synced) => {
        setFeedback({
          tone: "info",
          text: `Order ${synced.order.orderId} status: ${synced.order.status}.`,
        });
        return router.invalidate();
      })
      .catch(() => undefined);
  }, [highlightOrderId, orders, payments.configured, router]);

  function handleResumeOrder(order: PaymentOrderSummary) {
    setFeedback(null);
    launchSnapCheckout({
      order,
      snapJsUrl: payments.snapJsUrl,
      clientKey: payments.clientKey,
      onSettled: (orderId) => void handleSyncOrder(orderId),
      onFallbackRedirect: (url) => window.location.assign(url),
      onUnavailable: (message) => setFeedback({ tone: "error", text: message }),
    });
  }

  return (
    <section
      id="billing"
      className="settings-section account-billing"
      aria-label="Plan, credits, payments, and usage history"
    >
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <header className="settings-section__head settings-section__head--split">
        <div>
          <h2 id="account-plan-heading" className="settings-section__title">
            {copy.auth.account.planTitle}
          </h2>
          <p className="settings-section__lead">
            Monthly billing runs on UTC calendar months. Renewals are manual; unused credits do not
            roll over.
          </p>
        </div>
        <span className="status-pill status-pill--positive">{billing.planCatalog.name} active</span>
      </header>

      <dl className="billing-stats" aria-label="Credit balance summary">
        <div className="billing-stat">
          <dt>Available credits</dt>
          <dd>{active.availableCredits.toLocaleString("en-US")} available</dd>
        </div>
        <div className="billing-stat">
          <dt>Monthly allowance</dt>
          <dd>{netGranted.toLocaleString("en-US")} credits</dd>
        </div>
        <div className="billing-stat">
          <dt>Consumed</dt>
          <dd>{active.consumedCredits.toLocaleString("en-US")}</dd>
        </div>
        <div className="billing-stat">
          <dt>Reserved</dt>
          <dd>{active.reservedCredits.toLocaleString("en-US")}</dd>
        </div>
      </dl>

      <dl className="settings-list billing-details">
        <div className="settings-list__row">
          <dt>Billing window (UTC)</dt>
          <dd>
            {formatUtcTimestamp(active.periodStart)} — {formatUtcTimestamp(active.periodEnd)}
          </dd>
        </div>
        <div className="settings-list__row">
          <dt>Workspace entitlements</dt>
          <dd>
            {billing.activeJobsCount} / {active.concurrentJobsLimit} active jobs ·{" "}
            {active.maxPagesPerCrawl} max pages per crawl
          </dd>
        </div>
        <div className="settings-list__row">
          <dt>Renewal</dt>
          <dd>Manual monthly renewal · credits expire at the end of each period</dd>
        </div>
      </dl>

      {billing.scheduledPeriod ? (
        <Notice title={`Scheduled next period: ${billing.scheduledPeriod.planName}`}>
          Activates automatically at {formatUtcTimestamp(billing.scheduledPeriod.periodStart)} UTC
          with {billing.scheduledPeriod.allocatedCredits.toLocaleString("en-US")} fresh credits
          through {formatUtcTimestamp(billing.scheduledPeriod.periodEnd)} UTC.
        </Notice>
      ) : null}

      <div className="settings-actions">
        <Link to="/pricing" className="button-secondary button--small">
          {billing.currentPlan === "free" ? "Compare paid plans" : "Renew or change plan"}
        </Link>
      </div>

      <section className="settings-subsection" aria-labelledby="account-payments-heading">
        <h3 id="account-payments-heading" className="settings-subsection__title">
          Payment history
        </h3>
        {orders.length === 0 ? (
          <EmptyState variant="compact">
            <EmptyStateTitle as="p">No payment orders yet</EmptyStateTitle>
            <EmptyStateDescription>
              Monthly Pro and Max checkouts via Midtrans appear here with live verification status.
            </EmptyStateDescription>
          </EmptyState>
        ) : (
          <div className="billing-table-wrap">
            <table className="billing-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Plan &amp; Kind</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date (UTC)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <code>{order.orderId}</code>
                    </td>
                    <td>
                      <strong>{order.targetPlan.toUpperCase()}</strong> (
                      {formatPurchaseKind(order.purchaseKind)})
                    </td>
                    <td>{formatIdr(order.amountIdr)}</td>
                    <td>
                      <span
                        className={
                          order.status === "paid"
                            ? "status-pill status-pill--positive"
                            : "status-pill"
                        }
                      >
                        {order.status}
                      </span>
                      {order.reconciliationStatus === "pending_review" ? (
                        <div className="pricing-card__note">Pending review</div>
                      ) : null}
                    </td>
                    <td>{formatUtcTimestamp(order.paidAt ?? order.createdAt)}</td>
                    <td>
                      <div className="billing-table-actions">
                        {order.canReopen && payments.configured ? (
                          <button
                            type="button"
                            className="button-primary button--small"
                            onClick={() => handleResumeOrder(order)}
                          >
                            Resume checkout
                          </button>
                        ) : null}
                        {order.status === "pending" && payments.configured ? (
                          <button
                            type="button"
                            className="button-secondary button--small"
                            disabled={syncingOrderId === order.orderId}
                            onClick={() => void handleSyncOrder(order.orderId)}
                          >
                            {syncingOrderId === order.orderId ? (
                              <CircleNotchIcon
                                size={14}
                                weight="bold"
                                className="spin"
                                aria-hidden="true"
                              />
                            ) : null}
                            <span>Check status</span>
                          </button>
                        ) : null}
                        {order.status !== "pending" ? (
                          <span>{order.providerPaymentType ?? "Verified"}</span>
                        ) : !payments.configured ? (
                          <span>Gateway unavailable</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="settings-subsection" aria-labelledby="account-ledger-heading">
        <h3 id="account-ledger-heading" className="settings-subsection__title">
          Credit activity ledger
        </h3>
        {ledger.length === 0 ? (
          <EmptyState variant="compact">
            <EmptyStateDescription>No credit ledger entries recorded yet.</EmptyStateDescription>
          </EmptyState>
        ) : (
          <div className="billing-table-wrap">
            <table className="billing-table">
              <thead>
                <tr>
                  <th>Timestamp (UTC)</th>
                  <th>Event</th>
                  <th>Change</th>
                  <th>Workflow / Reason</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((item) => (
                  <tr key={item.id}>
                    <td>{formatUtcTimestamp(item.createdAt)}</td>
                    <td>{formatLedgerType(item.entryType)}</td>
                    <td>{formatDeltaSummary(item)}</td>
                    <td>
                      {item.scrapeMode ? (
                        <strong>
                          [{item.scrapeMode}] {item.scrapeDomain ?? ""} —{" "}
                        </strong>
                      ) : null}
                      {item.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
