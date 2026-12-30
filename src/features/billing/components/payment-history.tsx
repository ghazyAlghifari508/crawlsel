import { CircleNotchIcon } from "@phosphor-icons/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription } from "~/components/ui/empty-state";
import { formatIdr, getPlanDefinition } from "~/features/billing/catalog";
import type { BillingPageResult } from "~/features/billing/pagination";
import { loadPaymentHistoryPage } from "~/features/billing/services/server-fn";
import type { BillingPaymentOrder, PublicPaymentClientConfig } from "~/features/billing/types";
import {
  launchSnapCheckout,
  PaymentClientError,
  syncPaymentOrder,
} from "~/features/payments/client";
import { Notice } from "~/features/scrape/components/shared/notice";
import { formatUtcTimestamp } from "./billing-display";
import { BillingPagination } from "./billing-pagination";
import { useBillingPage } from "./use-billing-page";

function formatPurchaseKind(kind: BillingPaymentOrder["purchaseKind"]): string {
  if (kind === "activation") return "Activation";
  if (kind === "renewal") return "Monthly renewal";
  if (kind === "upgrade") return "Immediate upgrade";
  return "Scheduled downgrade";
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
  const router = useRouter();
  const syncingRef = useRef(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const { result, pending, goTo, retry } = useBillingPage(initial, loadPaymentHistoryPage);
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
    )
      return;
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
      <div className="billing-table-actions">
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
          <span>Gateway unavailable</span>
        ) : null}
      </div>
    );
  }

  return (
    <section className="settings-section" aria-labelledby="payment-history-heading">
      <h2 id="payment-history-heading" className="settings-section__title">
        Payment history
      </h2>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}
      {highlightedOrder &&
      highlightedOrder.status === "pending" &&
      (result.kind !== "ready" ||
        !result.data.items.some((item) => item.id === highlightedOrder.id)) ? (
        <Notice title="Pending payment">
          {getPlanDefinition(highlightedOrder.targetPlan).name} ?{" "}
          {formatIdr(highlightedOrder.amountIdr)}
          {orderActions(highlightedOrder)}
        </Notice>
      ) : null}
      {result.kind !== "ready" ? (
        <div role="alert" className="settings-section__head">
          <p>
            {result.kind === "unauthenticated"
              ? "Your session expired."
              : "Could not load payment history."}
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
          <EmptyStateDescription>No payments yet</EmptyStateDescription>
        </EmptyState>
      ) : (
        <>
          <div className="billing-table-wrap" aria-busy={pending}>
            <table className="billing-table" aria-labelledby="payment-history-heading">
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {result.data.items.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{getPlanDefinition(order.targetPlan).name}</strong>
                      <div className="billing-table__detail">
                        {formatPurchaseKind(order.purchaseKind)}
                      </div>
                    </td>
                    <td>{formatUtcTimestamp(order.paidAt ?? order.createdAt)}</td>
                    <td>{formatIdr(order.amountIdr)}</td>
                    <td>
                      <span
                        className={
                          order.status === "failed" || order.status === "chargeback"
                            ? "billing-status-error"
                            : undefined
                        }
                      >
                        {order.status.replaceAll("_", " ")}
                      </span>
                      {order.reconciliationStatus === "pending_review" ? (
                        <div className="billing-table__detail">Pending review</div>
                      ) : null}
                    </td>
                    <td>{orderActions(order)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <BillingPagination
            page={result.data}
            pending={pending}
            onPageChange={(page) => void goTo(page)}
            label="Payment history pages"
          />
        </>
      )}
    </section>
  );
}
