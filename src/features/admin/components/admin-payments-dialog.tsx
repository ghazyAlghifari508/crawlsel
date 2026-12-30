import { useEffect, useState } from "react";
import type { AdminPaymentOrderItem } from "~/features/admin/types";
import { formatIdr } from "~/features/billing/catalog";
import { Notice } from "~/features/scrape/components/shared/notice";
import {
  formatPaymentStatus,
  formatPlanLabel,
  formatPurchaseKind,
  formatReconciliationStatus,
  formatUtc,
} from "./admin-format";
import { AdminDialog } from "./admin-page";

const DEFAULT_SYNC_REASON = "Admin verified transaction status directly with Midtrans.";
const DEFAULT_RESOLVE_REASON =
  "Admin reviewed mismatch or reversal flag and marked reconciliation resolved.";

export function AdminPaymentDialog({
  order,
  midtransConfigured,
  busy,
  error,
  onClose,
  onReconcile,
}: {
  order: AdminPaymentOrderItem | null;
  midtransConfigured: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onReconcile: (
    orderId: string,
    action: "sync_provider" | "resolve_review",
    reason: string,
  ) => void;
}) {
  const [reason, setReason] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setValidationError(null);
    setReason(
      order.reconciliationStatus === "pending_review"
        ? DEFAULT_RESOLVE_REASON
        : DEFAULT_SYNC_REASON,
    );
  }, [order]);

  function submit(action: "sync_provider" | "resolve_review") {
    if (!order || busy) return;
    const trimmed = reason.trim();
    if (trimmed.length < 4) {
      setValidationError("Enter an audit reason of at least 4 characters.");
      return;
    }
    setValidationError(null);
    onReconcile(order.orderId, action, trimmed);
  }

  return (
    <AdminDialog
      open={Boolean(order)}
      title="Payment details"
      description="Inspect verified order metadata and perform authorized reconciliation actions."
      busy={busy}
      wide
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
            Close
          </button>
          {order && midtransConfigured ? (
            <button
              type="button"
              className="button-secondary"
              disabled={busy}
              onClick={() => submit("sync_provider")}
            >
              {busy ? "Processing…" : "Verify provider"}
            </button>
          ) : null}
          {order && order.reconciliationStatus === "pending_review" ? (
            <button
              type="button"
              className="button-primary"
              disabled={busy}
              onClick={() => submit("resolve_review")}
            >
              {busy ? "Processing…" : "Resolve review"}
            </button>
          ) : null}
        </>
      }
    >
      {order ? (
        <div className="admin-dialog-stack">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {validationError ? <Notice tone="error">{validationError}</Notice> : null}

          <dl className="admin-detail-list">
            <div className="admin-detail-list__row">
              <dt>Order ID</dt>
              <dd className="admin-mono">{order.orderId}</dd>
            </div>
            <div className="admin-detail-list__row">
              <dt>Customer</dt>
              <dd>{order.ownerEmail}</dd>
            </div>
            <div className="admin-detail-list__row">
              <dt>Plan</dt>
              <dd>
                {formatPlanLabel(order.targetPlan)} · {formatPurchaseKind(order.purchaseKind)}
              </dd>
            </div>
            <div className="admin-detail-list__row">
              <dt>Amount</dt>
              <dd className="admin-tabular">
                {formatIdr(order.amountIdr)} ({order.currency})
              </dd>
            </div>
            <div className="admin-detail-list__row">
              <dt>Payment status</dt>
              <dd>{formatPaymentStatus(order.status)}</dd>
            </div>
            <div className="admin-detail-list__row">
              <dt>Review state</dt>
              <dd>{formatReconciliationStatus(order.reconciliationStatus)}</dd>
            </div>
            {order.reconciliationNote ? (
              <div className="admin-detail-list__row">
                <dt>Review note</dt>
                <dd>{order.reconciliationNote}</dd>
              </div>
            ) : null}
            {order.providerTransactionId ? (
              <div className="admin-detail-list__row">
                <dt>Provider reference</dt>
                <dd className="admin-mono">{order.providerTransactionId}</dd>
              </div>
            ) : null}
            {order.providerPaymentType ? (
              <div className="admin-detail-list__row">
                <dt>Payment method</dt>
                <dd>{order.providerPaymentType}</dd>
              </div>
            ) : null}
            <div className="admin-detail-list__row">
              <dt>Created (UTC)</dt>
              <dd>{formatUtc(order.createdAt)}</dd>
            </div>
            {order.paidAt ? (
              <div className="admin-detail-list__row">
                <dt>Paid (UTC)</dt>
                <dd>{formatUtc(order.paidAt)}</dd>
              </div>
            ) : null}
            {order.expiresAt ? (
              <div className="admin-detail-list__row">
                <dt>Expires (UTC)</dt>
                <dd>{formatUtc(order.expiresAt)}</dd>
              </div>
            ) : null}
          </dl>

          {midtransConfigured || order.reconciliationStatus === "pending_review" ? (
            <label className="field-group">
              <span className="field-label">Audit reason</span>
              <input
                type="text"
                className="field"
                value={reason}
                minLength={4}
                maxLength={240}
                onChange={(event) => setReason(event.currentTarget.value)}
                disabled={busy}
              />
            </label>
          ) : null}
        </div>
      ) : null}
    </AdminDialog>
  );
}
