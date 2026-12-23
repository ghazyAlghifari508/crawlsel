import { CircleNotchIcon } from "@phosphor-icons/react";
import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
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
    <section className="billing-section" aria-label="Plan, credits, payments, and usage history">
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <section className="billing-card" aria-labelledby="account-plan-heading">
        <div className="pricing-card__head">
          <div>
            <h2 id="account-plan-heading" className="billing-card__title">
              Subscription &amp; Monthly Credits
            </h2>
            <p className="pricing-card__summary">
              All billing periods run on UTC calendar months without automatic renewal charges.
            </p>
          </div>
          <span className="status-pill status-pill--positive">
            {billing.planCatalog.name} active
          </span>
        </div>

        <dl className="account-details" style={{ marginTop: "16px" }}>
          <div className="account-details__row">
            <dt className="account-details__label">Billing window (UTC)</dt>
            <dd className="account-details__value">
              {formatUtcTimestamp(active.periodStart)} — {formatUtcTimestamp(active.periodEnd)}
            </dd>
          </div>
          <div className="account-details__row">
            <dt className="account-details__label">Credit balance</dt>
            <dd className="account-details__value">
              {active.availableCredits.toLocaleString("en-US")} available ·{" "}
              {active.consumedCredits.toLocaleString("en-US")} consumed ·{" "}
              {active.reservedCredits.toLocaleString("en-US")} reserved (of{" "}
              {(active.allocatedCredits + active.adjustedCredits).toLocaleString("en-US")} net
              granted)
            </dd>
          </div>
          <div className="account-details__row">
            <dt className="account-details__label">Workspace entitlements</dt>
            <dd className="account-details__value">
              {billing.activeJobsCount} / {active.concurrentJobsLimit} active jobs ·{" "}
              {active.maxPagesPerCrawl} max pages per crawl
            </dd>
          </div>
        </dl>

        {billing.scheduledPeriod ? (
          <div style={{ marginTop: "16px" }}>
            <Notice title={`Scheduled next period: ${billing.scheduledPeriod.planName}`}>
              Activates automatically at {formatUtcTimestamp(billing.scheduledPeriod.periodStart)}{" "}
              UTC with {billing.scheduledPeriod.allocatedCredits.toLocaleString("en-US")} fresh
              credits through {formatUtcTimestamp(billing.scheduledPeriod.periodEnd)} UTC.
            </Notice>
          </div>
        ) : null}

        <div className="account-card__actions">
          <Link to="/pricing" className="button-secondary">
            {billing.currentPlan === "free" ? "Compare paid plans" : "Renew or change plan"}
          </Link>
        </div>
      </section>

      <section
        aria-labelledby="account-payments-heading"
        className="billing-section"
        style={{ marginTop: 0 }}
      >
        <h2 id="account-payments-heading" className="type-heading-sm">
          Payment history
        </h2>
        {orders.length === 0 ? (
          <Notice title="No payment orders yet">
            Monthly Pro and Max checkouts via Midtrans appear here with live verification status.
          </Notice>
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
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        {order.canReopen && payments.configured ? (
                          <button
                            type="button"
                            className="button-primary"
                            onClick={() => handleResumeOrder(order)}
                          >
                            Resume checkout
                          </button>
                        ) : null}
                        {order.status === "pending" && payments.configured ? (
                          <button
                            type="button"
                            className="button-secondary"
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

      <section
        aria-labelledby="account-ledger-heading"
        className="billing-section"
        style={{ marginTop: 0 }}
      >
        <h2 id="account-ledger-heading" className="type-heading-sm">
          Credit activity ledger
        </h2>
        {ledger.length === 0 ? (
          <Notice>No credit ledger entries recorded yet.</Notice>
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
