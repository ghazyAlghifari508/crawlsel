import type {
  AdminAuditLogItem,
  AdminPage as AdminPageData,
  AdminPaymentOrder,
} from "~/features/admin/types";
import { formatIdr } from "~/features/billing/catalog";
import type { CreditLedgerItem } from "~/features/billing/types";
import {
  formatAuditAction,
  formatLedgerEvent,
  formatPaymentStatus,
  formatPlanLabel,
  formatPurchaseKind,
  formatReconciliationStatus,
  formatShortUtcDate,
  formatSignedInteger,
  formatUtcTime,
} from "./admin-format";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminPagination,
  AdminTableSkeleton,
  AdminTableSurface,
} from "./admin-page";

export function AdminUserCreditLedgerSection({
  page,
  loading,
  error,
  onPageChange,
}: {
  page: AdminPageData<CreditLedgerItem>;
  loading: boolean;
  error: string | null;
  onPageChange: (page: number) => void;
}) {
  return (
    <section className="admin-section" aria-labelledby="admin-credit-ledger">
      <div className="admin-section__head">
        <h2 id="admin-credit-ledger" className="admin-section__title">
          Credit ledger
        </h2>
        <span className="admin-section__count">
          {page.total.toLocaleString("en-US")} {page.total === 1 ? "entry" : "entries"}
        </span>
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => onPageChange(page.page)} /> : null}

      <AdminTableSurface>
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col" className="admin-col-num">
                Available
              </th>
              <th scope="col" className="admin-col-num admin-col-optional">
                Reserved / used
              </th>
              <th scope="col">Reason</th>
              <th scope="col" className="admin-col-date">
                Time (UTC)
              </th>
            </tr>
          </thead>
          {loading ? (
            <AdminTableSkeleton columns={5} rows={Math.min(Math.max(page.items.length, 3), 6)} />
          ) : page.items.length > 0 ? (
            <tbody>
              {page.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="admin-cell-primary">{formatLedgerEvent(item.entryType)}</span>
                    {item.scrapeDomain ? (
                      <span className="admin-cell-secondary">{item.scrapeDomain}</span>
                    ) : null}
                  </td>
                  <td className="admin-col-num admin-tabular">
                    {formatSignedInteger(item.availableDelta)}
                  </td>
                  <td className="admin-col-num admin-tabular admin-col-optional">
                    {formatSignedInteger(item.reservedDelta)} /{" "}
                    {formatSignedInteger(item.consumedDelta)}
                  </td>
                  <td>
                    <span className="admin-wrap">{item.reason}</span>
                  </td>
                  <td className="admin-col-date">
                    <span className="admin-cell-primary">{formatShortUtcDate(item.createdAt)}</span>
                    <span className="admin-cell-secondary">{formatUtcTime(item.createdAt)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          ) : null}
        </table>
        {!loading && page.items.length === 0 ? (
          <AdminEmptyState variant="compact" title="No credit entries recorded yet." />
        ) : null}
      </AdminTableSurface>

      <AdminPagination
        page={page.page}
        pageSize={page.pageSize}
        total={page.total}
        pageCount={page.pageCount}
        itemLabel={page.total === 1 ? "entry" : "entries"}
        pending={loading}
        onPageChange={onPageChange}
      />
    </section>
  );
}

export function AdminUserOrdersSection({
  page,
  loading,
  error,
  onPageChange,
}: {
  page: AdminPageData<AdminPaymentOrder>;
  loading: boolean;
  error: string | null;
  onPageChange: (page: number) => void;
}) {
  return (
    <section className="admin-section" aria-labelledby="admin-user-orders">
      <div className="admin-section__head">
        <h2 id="admin-user-orders" className="admin-section__title">
          Payment orders
        </h2>
        <span className="admin-section__count">
          {page.total.toLocaleString("en-US")} {page.total === 1 ? "order" : "orders"}
        </span>
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => onPageChange(page.page)} /> : null}

      <AdminTableSurface>
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Plan</th>
              <th scope="col" className="admin-col-num">
                Amount
              </th>
              <th scope="col">Status</th>
              <th scope="col" className="admin-col-date">
                Created
              </th>
            </tr>
          </thead>
          {loading ? (
            <AdminTableSkeleton columns={5} rows={Math.min(Math.max(page.items.length, 3), 6)} />
          ) : page.items.length > 0 ? (
            <tbody>
              {page.items.map((ord) => (
                <tr key={ord.id}>
                  <td className="admin-mono">{ord.orderId}</td>
                  <td>
                    {formatPlanLabel(ord.targetPlan)} · {formatPurchaseKind(ord.purchaseKind)}
                  </td>
                  <td className="admin-col-num admin-tabular">{formatIdr(ord.amountIdr)}</td>
                  <td>
                    <span className="admin-cell-primary">{formatPaymentStatus(ord.status)}</span>
                    {ord.reconciliationStatus !== "not_required" ? (
                      <span className="admin-cell-secondary">
                        {formatReconciliationStatus(ord.reconciliationStatus)}
                      </span>
                    ) : null}
                  </td>
                  <td className="admin-col-date">
                    <span className="admin-cell-primary">{formatShortUtcDate(ord.createdAt)}</span>
                    <span className="admin-cell-secondary">{formatUtcTime(ord.createdAt)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          ) : null}
        </table>
        {!loading && page.items.length === 0 ? (
          <AdminEmptyState variant="compact" title="No payment orders for this account." />
        ) : null}
      </AdminTableSurface>

      <AdminPagination
        page={page.page}
        pageSize={page.pageSize}
        total={page.total}
        pageCount={page.pageCount}
        itemLabel={page.total === 1 ? "order" : "orders"}
        pending={loading}
        onPageChange={onPageChange}
      />
    </section>
  );
}

export function AdminUserAuditSection({ logs }: { logs: AdminAuditLogItem[] }) {
  return (
    <section className="admin-section" aria-labelledby="admin-user-audit">
      <div className="admin-section__head">
        <h2 id="admin-user-audit" className="admin-section__title">
          Administrative history
        </h2>
      </div>

      {logs.length === 0 ? (
        <div className="admin-panel admin-panel--compact">
          <AdminEmptyState
            variant="compact"
            title="No administrative actions recorded for this account."
          />
        </div>
      ) : (
        <AdminTableSurface>
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">Administrator</th>
                <th scope="col" className="admin-col-num">
                  Delta
                </th>
                <th scope="col">Reason</th>
                <th scope="col" className="admin-col-date">
                  Time (UTC)
                </th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{formatAuditAction(log.action)}</td>
                  <td>{log.actorEmail}</td>
                  <td className="admin-col-num admin-tabular">
                    {log.creditDelta !== null ? formatSignedInteger(log.creditDelta) : "—"}
                  </td>
                  <td>
                    <span className="admin-wrap">{log.reason}</span>
                  </td>
                  <td className="admin-col-date">
                    <span className="admin-cell-primary">{formatShortUtcDate(log.createdAt)}</span>
                    <span className="admin-cell-secondary">{formatUtcTime(log.createdAt)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableSurface>
      )}
    </section>
  );
}
