import { CircleNotchIcon } from "@phosphor-icons/react";
import { useRouter } from "@tanstack/react-router";
import { Receipt } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { formatIdr, getPlanDefinition } from "~/features/billing/catalog";
import { BILLING_PAGE_SIZE, type BillingPageResult } from "~/features/billing/pagination";
import { loadPaymentHistoryPage } from "~/features/billing/services/server-fn";
import type { BillingPaymentOrder, PublicPaymentClientConfig } from "~/features/billing/types";
import {
  launchSnapCheckout,
  PaymentClientError,
  syncPaymentOrder,
} from "~/features/payments/client";
import { Notice } from "~/features/scrape/components/shared/notice";
import { formatBillingDate, formatUtcTimestamp } from "./billing-display";
import { BillingPagination } from "./billing-pagination";
import { useBillingPage } from "./use-billing-page";

function formatPurchaseKind(kind: BillingPaymentOrder["purchaseKind"]): string {
  if (kind === "activation") return "Activation";
  if (kind === "renewal") return "Monthly renewal";
  if (kind === "upgrade") return "Immediate upgrade";
  return "Scheduled downgrade";
}

function formatPaymentStatus(status: BillingPaymentOrder["status"]): string {
  const raw = status.replaceAll("_", " ");
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function PaymentHistory({
  initial,
  payments,
  highlightedOrder,
  returnedOrderId,
}: {
  initial: BillingPageResult<BillingPaymentOrder>;
  payments: PublicPaymentClientConfig;
  highlightedOrder: BillingPaymentOrder | null;
  returnedOrderId?: string;
}) {
  const headingId = useId();
  const router = useRouter();
  const syncingRef = useRef(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const { result, pending, goTo, retry } = useBillingPage(
    initial,
    loadPaymentHistoryPage,
    (page) => ({ page, pageSize: BILLING_PAGE_SIZE }),
  );

  async function handleSyncOrder(orderId: string) {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncingOrderId(orderId);
    setFeedback(null);
    try {
      const synced = await syncPaymentOrder(orderId);
      setFeedback({
        tone: "info",
        text: `Order ${synced.order.orderId} verified: status is ${synced.order.status}.`,
      });
      await router.invalidate();
      if (result.kind === "ready" && result.data.page > 1) await goTo(result.data.page);
    } catch (error) {
      setFeedback({
        tone: "error",
        text:
          error instanceof PaymentClientError
            ? error.message
            : "Could not verify payment status right now.",
      });
    } finally {
      syncingRef.current = false;
      setSyncingOrderId(null);
    }
  }

  const autoSyncedOrderRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      !payments.configured ||
      !returnedOrderId ||
      highlightedOrder?.orderId !== returnedOrderId ||
      highlightedOrder.status !== "pending" ||
      autoSyncedOrderRef.current === returnedOrderId ||
      syncingRef.current
    ) {
      return;
    }
    autoSyncedOrderRef.current = returnedOrderId;
    syncingRef.current = true;
    setSyncingOrderId(returnedOrderId);
    void syncPaymentOrder(returnedOrderId)
      .then(async (synced) => {
        setFeedback({
          tone: "info",
          text: `Order ${synced.order.orderId} status: ${synced.order.status}.`,
        });
        await router.invalidate();
      })
      .catch(() =>
        setFeedback({ tone: "error", text: "Could not verify payment status right now." }),
      )
      .finally(() => {
        syncingRef.current = false;
        setSyncingOrderId(null);
      });
  }, [returnedOrderId, highlightedOrder, payments.configured, router]);

  function handleResumeOrder(order: BillingPaymentOrder) {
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

  function orderActions(order: BillingPaymentOrder) {
    return (
      <div className="billing-order-actions">
        {order.canReopen && payments.configured ? (
          <button
            type="button"
            className="button-secondary button--small"
            disabled={syncingOrderId !== null}
            onClick={() => handleResumeOrder(order)}
          >
            Resume checkout
          </button>
        ) : null}
        {order.status === "pending" && payments.configured ? (
          <button
            type="button"
            className="button-secondary button--small"
            disabled={syncingOrderId !== null}
            onClick={() => void handleSyncOrder(order.orderId)}
          >
            {syncingOrderId === order.orderId ? (
              <CircleNotchIcon size={14} className="spin" aria-hidden="true" />
            ) : null}{" "}
            Check status
          </button>
        ) : null}
        {order.status === "pending" && !payments.configured ? (
          <span className="billing-cell-secondary">Gateway unavailable</span>
        ) : null}
      </div>
    );
  }

  const hasRowActions =
    result.kind === "ready" &&
    result.data.items.some((order) => order.status === "pending" || order.canReopen);

  return (
    <section className="billing-block" aria-labelledby={headingId}>
      <div className="billing-block__head">
        <h2 id={headingId} className="billing-block__title">
          Payment history
        </h2>
      </div>

      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      {highlightedOrder &&
      highlightedOrder.status === "pending" &&
      (result.kind !== "ready" ||
        !result.data.items.some((item) => item.id === highlightedOrder.id)) ? (
        <Notice title="Pending payment">
          {getPlanDefinition(highlightedOrder.targetPlan).name} ·{" "}
          {formatIdr(highlightedOrder.amountIdr)}
          {orderActions(highlightedOrder)}
        </Notice>
      ) : null}

      <div className="billing-data-surface" aria-busy={pending}>
        <div className="billing-data-scroll">
          <table className="billing-data-table" aria-labelledby={headingId}>
            <caption className="visually-hidden">
              Payment orders and subscription transactions for your account.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="billing-col-date">
                  Date (UTC)
                </th>
                <th scope="col">Plan</th>
                <th scope="col" className="billing-col-amount">
                  Amount
                </th>
                <th scope="col" className="billing-col-status">
                  Status
                </th>
                {hasRowActions ? (
                  <th scope="col" className="billing-col-actions">
                    Actions
                  </th>
                ) : null}
              </tr>
            </thead>
            {result.kind === "ready" && result.data.items.length > 0 ? (
              <tbody>
                {result.data.items.map((order) => {
                  const timestamp = order.paidAt ?? order.createdAt;
                  return (
                    <tr
                      key={order.id}
                      className={
                        pending ? "billing-data-row billing-table-row--pending" : "billing-data-row"
                      }
                    >
                      <td className="billing-col-date">
                        <time dateTime={timestamp} title={`${formatUtcTimestamp(timestamp)} UTC`}>
                          {formatBillingDate(timestamp)}
                        </time>
                      </td>
                      <td>
                        <span className="billing-cell-primary">
                          {getPlanDefinition(order.targetPlan).name}
                        </span>
                        <span className="billing-cell-secondary">
                          {formatPurchaseKind(order.purchaseKind)}
                        </span>
                      </td>
                      <td className="billing-col-amount">{formatIdr(order.amountIdr)}</td>
                      <td className="billing-col-status">
                        <span
                          className={
                            order.status === "failed" || order.status === "chargeback"
                              ? "billing-status-text--error"
                              : undefined
                          }
                        >
                          {formatPaymentStatus(order.status)}
                        </span>
                        {order.reconciliationStatus === "pending_review" ? (
                          <span className="billing-cell-secondary">Pending review</span>
                        ) : null}
                      </td>
                      {hasRowActions ? (
                        <td className="billing-col-actions">{orderActions(order)}</td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            ) : null}
          </table>
        </div>

        {result.kind !== "ready" ? (
          <div role="alert" className="billing-error-bar">
            <p>
              {result.kind === "unauthenticated"
                ? "Your session expired."
                : "Could not load payment history."}
            </p>
            <button
              type="button"
              className="button-secondary button--small"
              disabled={pending}
              onClick={() => void retry()}
            >
              {pending ? "Loading…" : "Retry"}
            </button>
          </div>
        ) : null}

        {result.kind === "ready" && result.data.items.length === 0 ? (
          <div className="billing-table-empty">
            <span className="billing-table-empty__icon" aria-hidden="true">
              <Receipt size={18} strokeWidth={1.75} />
            </span>
            <p className="billing-table-empty__title">No payments yet</p>
            <p className="billing-table-empty__description">
              Your payment history will appear here.
            </p>
          </div>
        ) : null}
      </div>

      {result.kind === "ready" ? (
        <BillingPagination
          page={result.data}
          pending={pending}
          onPageChange={(page) => void goTo(page)}
          label="Payment history pages"
          singularLabel="payment"
          pluralLabel="payments"
        />
      ) : null}
    </section>
  );
}
