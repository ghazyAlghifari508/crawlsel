import { useNavigate, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from "~/components/ui/empty-state";
import type { AdminPaymentOrderItem } from "~/features/admin/types";
import { formatIdr } from "~/features/billing/catalog";
import type { PaymentOrderStatus, PaymentReconciliationStatus } from "~/features/billing/types";
import { Notice } from "~/features/scrape/components/shared/notice";

export function AdminPaymentsView({
  orders,
  midtransConfigured,
  initialStatus,
  initialReconciliation,
  initialSearch,
}: {
  orders: AdminPaymentOrderItem[];
  midtransConfigured: boolean;
  initialStatus?: PaymentOrderStatus;
  initialReconciliation?: PaymentReconciliationStatus;
  initialSearch?: string;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const [search, setSearch] = useState(initialSearch ?? "");
  const [status, setStatus] = useState<string>(initialStatus ?? "");
  const [reconciliation, setReconciliation] = useState<string>(initialReconciliation ?? "");
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const activeFilters = Boolean(
    (initialSearch ?? "").trim() || initialStatus || initialReconciliation,
  );
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  function clearFilters() {
    setSearch("");
    setStatus("");
    setReconciliation("");
    void navigate({ to: "/admin/payments", search: {} });
  }

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    void navigate({
      to: "/admin/payments",
      search: {
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(status ? { status: status as PaymentOrderStatus } : {}),
        ...(reconciliation
          ? { reconciliation: reconciliation as PaymentReconciliationStatus }
          : {}),
      },
    });
  }

  async function runReconcile(orderId: string, action: "sync_provider" | "resolve_review") {
    if (busyOrder) return;
    setBusyOrder(orderId);
    setFeedback(null);
    const reason =
      action === "sync_provider"
        ? "Admin verified transaction status directly with Midtrans."
        : "Admin reviewed mismatch/reversal flag and marked reconciliation resolved.";
    try {
      const response = await fetch(`/api/admin/payments/${encodeURIComponent(orderId)}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        order?: { status: string; reconciliationStatus: string };
      } | null;
      if (!response.ok) {
        setFeedback({
          tone: "error",
          text: payload?.error ?? `Action failed (HTTP ${response.status}).`,
        });
        return;
      }
      setFeedback({
        tone: "info",
        text: `Order ${orderId} updated: status=${payload?.order?.status ?? "?"}, review=${payload?.order?.reconciliationStatus ?? "?"}.`,
      });
      await router.invalidate();
    } catch {
      setFeedback({ tone: "error", text: "Network error during payment reconciliation." });
    } finally {
      setBusyOrder(null);
    }
  }

  return (
    <div className="billing-section admin-section">
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <form
        onSubmit={applyFilter}
        className="billing-summary-bar admin-toolbar"
        aria-label="Filter payments"
      >
        <div className="billing-summary-bar__meta">
          <input
            aria-label="Search order ID or user email"
            className="field"
            placeholder="Order ID or email..."
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
          />
          <select
            aria-label="Filter by order status"
            className="field"
            value={status}
            onChange={(e) => setStatus(e.currentTarget.value)}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="failed">Failed</option>
            <option value="expired">Expired</option>
            <option value="refunded">Refunded</option>
            <option value="chargeback">Chargeback</option>
          </select>
          <select
            aria-label="Filter by reconciliation state"
            className="field"
            value={reconciliation}
            onChange={(e) => setReconciliation(e.currentTarget.value)}
          >
            <option value="">All review states</option>
            <option value="pending_review">Pending review</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
        <button type="submit" className="button-secondary">
          Apply filter
        </button>
      </form>

      {orders.length === 0 ? (
        <EmptyState variant="compact">
          <EmptyStateTitle as="h2">
            {activeFilters ? "No matching payment orders" : "No payment orders yet"}
          </EmptyStateTitle>
          <EmptyStateDescription>
            {activeFilters
              ? "Try a different search, status or review filter."
              : "Checkout orders will appear here with their verification status."}
          </EmptyStateDescription>
          {activeFilters ? (
            <EmptyStateActions>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            </EmptyStateActions>
          ) : null}
        </EmptyState>
      ) : (
        <div className="billing-table-wrap">
          <table className="billing-table">
            <thead>
              <tr>
                <th>Order &amp; Owner</th>
                <th>Plan &amp; Amount</th>
                <th>Status</th>
                <th>Reconciliation</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((ord) => (
                <tr key={ord.id}>
                  <td>
                    <div>
                      <code>{ord.orderId}</code>
                    </div>
                    <div className="pricing-card__note">{ord.ownerEmail}</div>
                  </td>
                  <td>
                    {ord.targetPlan.toUpperCase()} ({ord.purchaseKind}) — {formatIdr(ord.amountIdr)}
                  </td>
                  <td>{ord.status}</td>
                  <td>
                    <div>{ord.reconciliationStatus}</div>
                    {ord.reconciliationNote ? (
                      <div className="pricing-card__note">{ord.reconciliationNote}</div>
                    ) : null}
                  </td>
                  <td>
                    <div className="admin-table-actions">
                      {midtransConfigured ? (
                        <button
                          type="button"
                          className="button-secondary"
                          disabled={busyOrder === ord.orderId}
                          onClick={() => void runReconcile(ord.orderId, "sync_provider")}
                        >
                          Verify provider
                        </button>
                      ) : null}
                      {ord.reconciliationStatus === "pending_review" ? (
                        <button
                          type="button"
                          className="button-primary"
                          disabled={busyOrder === ord.orderId}
                          onClick={() => void runReconcile(ord.orderId, "resolve_review")}
                        >
                          Resolve review
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
