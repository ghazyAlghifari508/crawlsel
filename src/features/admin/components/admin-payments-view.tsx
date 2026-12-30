import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { AlertTriangle, Check, ChevronRight, Clock, Minus, Search, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AdminPage as AdminPageData, AdminPaymentOrderItem } from "~/features/admin/types";
import { formatIdr } from "~/features/billing/catalog";
import type { PaymentOrderStatus, PaymentReconciliationStatus } from "~/features/billing/types";
import { Notice } from "~/features/scrape/components/shared/notice";
import {
  formatPaymentStatus,
  formatPlanLabel,
  formatPurchaseKind,
  formatReconciliationStatus,
  formatShortUtcDate,
  formatUtcTime,
} from "./admin-format";
import {
  AdminEmptyState,
  AdminFilterToolbar,
  AdminPage,
  AdminPageHeader,
  AdminPagination,
  AdminTableSkeleton,
  AdminTableSurface,
  ReceiptEmptyIllustration,
} from "./admin-page";
import { AdminPaymentDialog } from "./admin-payments-dialog";

function PaymentStatusCell({ status }: { status: PaymentOrderStatus }) {
  const icon =
    status === "paid" ? (
      <Check size={15} strokeWidth={2} aria-hidden="true" />
    ) : status === "failed" || status === "chargeback" ? (
      <XCircle size={15} strokeWidth={1.75} aria-hidden="true" />
    ) : status === "pending" || status === "creating_payment" ? (
      <Clock size={15} strokeWidth={1.75} aria-hidden="true" />
    ) : (
      <Minus size={15} strokeWidth={1.75} aria-hidden="true" />
    );

  const toneClass =
    status === "failed" || status === "chargeback"
      ? "admin-status admin-status--danger"
      : status === "refunded"
        ? "admin-status admin-status--warning"
        : "admin-status";

  return (
    <span className={toneClass}>
      {icon}
      <span>{formatPaymentStatus(status)}</span>
    </span>
  );
}

export function AdminPaymentsView({
  data,
  midtransConfigured,
  initialStatus,
  initialReconciliation,
  initialSearch,
}: {
  data: AdminPageData<AdminPaymentOrderItem>;
  midtransConfigured: boolean;
  initialStatus?: PaymentOrderStatus;
  initialReconciliation?: PaymentReconciliationStatus;
  initialSearch?: string;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const loading = useRouterState({
    select: (state) =>
      state.status === "pending" && state.location.pathname.startsWith("/admin/payments"),
  });
  const [search, setSearch] = useState(initialSearch ?? "");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeFilters = Boolean(
    (initialSearch ?? "").trim() || initialStatus || initialReconciliation,
  );

  const selectedOrder = selectedOrderId
    ? (data.items.find((item) => item.orderId === selectedOrderId) ?? null)
    : null;

  useEffect(() => {
    setSearch(initialSearch ?? "");
  }, [initialSearch]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  function updateQuery(next: {
    search?: string;
    status?: PaymentOrderStatus;
    reconciliation?: PaymentReconciliationStatus;
    page?: number;
  }) {
    const cleanSearch = next.search?.trim();
    void navigate({
      to: "/admin/payments",
      search: {
        ...(cleanSearch ? { search: cleanSearch } : {}),
        ...(next.status ? { status: next.status } : {}),
        ...(next.reconciliation ? { reconciliation: next.reconciliation } : {}),
        ...(next.page && next.page > 1 ? { page: next.page } : {}),
      },
    });
  }

  function handleSearchChange(value: string) {
    setSearch(value);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      updateQuery({
        search: value,
        status: initialStatus,
        reconciliation: initialReconciliation,
        page: 1,
      });
    }, 300);
  }

  function clearFilters() {
    clearTimeout(timerRef.current);
    setSearch("");
    void navigate({ to: "/admin/payments", search: {} });
  }

  async function runReconcile(
    orderId: string,
    action: "sync_provider" | "resolve_review",
    reason: string,
  ) {
    if (busyOrder) return;
    setBusyOrder(orderId);
    setDialogError(null);
    setFeedback(null);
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
        setDialogError(payload?.error ?? `Action failed (HTTP ${response.status}).`);
        return;
      }
      setSelectedOrderId(null);
      setFeedback({
        tone: "info",
        text: `Order ${orderId} updated (${payload?.order?.status ?? "?"}, review: ${payload?.order?.reconciliationStatus ?? "?"}).`,
      });
      await router.invalidate();
    } catch {
      setDialogError("Network error during payment reconciliation.");
    } finally {
      setBusyOrder(null);
    }
  }

  const meta =
    data.total > 0
      ? `${data.total.toLocaleString("en-US")} payment ${data.total === 1 ? "order" : "orders"}`
      : undefined;

  return (
    <AdminPage>
      <AdminPageHeader title="Payments" meta={meta} />

      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <AdminFilterToolbar label="Filter payments">
        <div className="admin-search">
          <Search size={16} strokeWidth={1.75} className="admin-search__icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search order ID or customer email"
            className="field admin-search__input"
            placeholder="Search orders..."
            value={search}
            onChange={(event) => handleSearchChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                clearTimeout(timerRef.current);
                updateQuery({
                  search,
                  status: initialStatus,
                  reconciliation: initialReconciliation,
                  page: 1,
                });
              }
            }}
          />
        </div>
        <select
          aria-label="Filter by payment status"
          className="field admin-select"
          value={initialStatus ?? ""}
          onChange={(event) => {
            clearTimeout(timerRef.current);
            updateQuery({
              search,
              status: (event.currentTarget.value || undefined) as PaymentOrderStatus | undefined,
              reconciliation: initialReconciliation,
              page: 1,
            });
          }}
        >
          <option value="">All statuses</option>
          <option value="creating_payment">Creating</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
          <option value="refunded">Refunded</option>
          <option value="chargeback">Chargeback</option>
        </select>
        <select
          aria-label="Filter by review state"
          className="field admin-select"
          value={initialReconciliation ?? ""}
          onChange={(event) => {
            clearTimeout(timerRef.current);
            updateQuery({
              search,
              status: initialStatus,
              reconciliation: (event.currentTarget.value || undefined) as
                | PaymentReconciliationStatus
                | undefined,
              page: 1,
            });
          }}
        >
          <option value="">All review states</option>
          <option value="pending_review">Pending review</option>
          <option value="resolved">Resolved</option>
          <option value="not_required">Not required</option>
        </select>
        {activeFilters && (loading || data.items.length > 0) ? (
          <button type="button" className="button-ghost" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
      </AdminFilterToolbar>

      <AdminTableSurface>
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Customer</th>
              <th scope="col" className="admin-col-num">
                Amount
              </th>
              <th scope="col">Status</th>
              <th scope="col" className="admin-col-optional">
                Review
              </th>
              <th scope="col" className="admin-col-date">
                Date
              </th>
              <th scope="col" className="admin-col-actions">
                <span className="visually-hidden">Inspect</span>
              </th>
            </tr>
          </thead>
          {loading ? (
            <AdminTableSkeleton columns={7} rows={Math.min(Math.max(data.items.length, 3), 6)} />
          ) : data.items.length > 0 ? (
            <tbody>
              {data.items.map((ord) => (
                <tr key={ord.id}>
                  <td>
                    <span className="admin-cell-primary admin-mono">{ord.orderId}</span>
                    <span className="admin-cell-secondary">
                      {formatPlanLabel(ord.targetPlan)} · {formatPurchaseKind(ord.purchaseKind)}
                    </span>
                  </td>
                  <td>
                    <span className="admin-truncate" title={ord.ownerEmail}>
                      {ord.ownerEmail}
                    </span>
                  </td>
                  <td className="admin-col-num admin-tabular">{formatIdr(ord.amountIdr)}</td>
                  <td>
                    <PaymentStatusCell status={ord.status} />
                  </td>
                  <td className="admin-col-optional">
                    {ord.reconciliationStatus === "pending_review" ? (
                      <span className="admin-status admin-status--warning">
                        <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>{formatReconciliationStatus(ord.reconciliationStatus)}</span>
                      </span>
                    ) : (
                      <span className="admin-muted">
                        {formatReconciliationStatus(ord.reconciliationStatus)}
                      </span>
                    )}
                  </td>
                  <td className="admin-col-date">
                    <span className="admin-cell-primary">{formatShortUtcDate(ord.createdAt)}</span>
                    <span className="admin-cell-secondary">{formatUtcTime(ord.createdAt)}</span>
                  </td>
                  <td className="admin-col-actions">
                    <button
                      type="button"
                      className="admin-icon-btn"
                      aria-label={`Inspect payment ${ord.orderId}`}
                      onClick={() => {
                        setDialogError(null);
                        setSelectedOrderId(ord.orderId);
                      }}
                    >
                      <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          ) : null}
        </table>
        {!loading && data.items.length === 0 ? (
          data.hasAny ? (
            <AdminEmptyState
              media={<Search size={20} strokeWidth={1.75} />}
              title="No matching results"
              description="Try a different search or change your filters."
              action={
                <button type="button" className="button-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              }
            />
          ) : (
            <AdminEmptyState
              media={<ReceiptEmptyIllustration />}
              title="No payments yet"
              description="Payment orders will appear here."
            />
          )
        ) : null}
      </AdminTableSurface>

      <AdminPagination
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        pageCount={data.pageCount}
        itemLabel={data.total === 1 ? "order" : "orders"}
        pending={loading}
        onPageChange={(page) =>
          updateQuery({
            search: initialSearch,
            status: initialStatus,
            reconciliation: initialReconciliation,
            page,
          })
        }
      />

      <AdminPaymentDialog
        order={selectedOrder}
        midtransConfigured={midtransConfigured}
        busy={busyOrder === selectedOrder?.orderId}
        error={dialogError}
        onClose={() => {
          if (!busyOrder) {
            setSelectedOrderId(null);
            setDialogError(null);
          }
        }}
        onReconcile={(orderId, action, reason) => void runReconcile(orderId, action, reason)}
      />
    </AdminPage>
  );
}
