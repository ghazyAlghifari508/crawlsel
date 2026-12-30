import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { AdminOverviewData } from "~/features/admin/types";
import {
  formatAuditAction,
  formatShortUtcDate,
  formatSignedInteger,
  formatUtcTime,
} from "./admin-format";
import { AdminEmptyState, AdminPage, AdminPageHeader, AdminTableSurface } from "./admin-page";

export function AdminOverviewView({ data }: { data: AdminOverviewData }) {
  const paidPlanUsers = data.activePaidSubscriptions.pro + data.activePaidSubscriptions.max;
  const planRows = [
    { key: "free", label: "Free", count: data.activeFreeSubscriptions },
    { key: "pro", label: "Pro", count: data.activePaidSubscriptions.pro },
    { key: "max", label: "Max", count: data.activePaidSubscriptions.max },
  ];
  const planDenominator = planRows.reduce((sum, row) => sum + row.count, 0);
  const unassignedUsers = Math.max(0, data.totalUsers - planDenominator);

  return (
    <AdminPage>
      <AdminPageHeader title="Overview" />

      <section className="admin-metrics-strip" aria-label="Operational summary">
        <div className="admin-metric">
          <span className="admin-metric__label">Total users</span>
          <span className="admin-metric__value">{data.totalUsers.toLocaleString("en-US")}</span>
        </div>
        <div className="admin-metric">
          <span className="admin-metric__label">Paid-plan users</span>
          <span className="admin-metric__value">{paidPlanUsers.toLocaleString("en-US")}</span>
        </div>
        <div className="admin-metric">
          <span className="admin-metric__label">Active jobs</span>
          <span className="admin-metric__value">
            {data.totalActiveScrapeJobs.toLocaleString("en-US")}
          </span>
        </div>
        <div className="admin-metric">
          <span className="admin-metric__label">Failed 24h</span>
          <span
            className={
              data.totalFailedScrapeJobs24h > 0
                ? "admin-metric__value admin-text-danger"
                : "admin-metric__value"
            }
          >
            {data.totalFailedScrapeJobs24h.toLocaleString("en-US")}
          </span>
        </div>
      </section>

      <div className="admin-overview-grid">
        <section className="admin-panel" aria-labelledby="admin-subscription-breakdown">
          <h2 id="admin-subscription-breakdown" className="admin-panel__title">
            Subscription breakdown
          </h2>
          <div className="admin-breakdown">
            {planRows.map((row) => {
              const pct =
                planDenominator > 0 ? Math.min(100, (row.count / planDenominator) * 100) : 0;
              return (
                <div key={row.key} className="admin-breakdown__row">
                  <span className="admin-breakdown__label">{row.label}</span>
                  <div
                    className="admin-breakdown__track"
                    role="progressbar"
                    aria-label={`${row.label} active plan share`}
                    aria-valuemin={0}
                    aria-valuemax={planDenominator}
                    aria-valuenow={row.count}
                  >
                    <span className="admin-breakdown__fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="admin-breakdown__count">
                    {row.count.toLocaleString("en-US")}
                  </span>
                </div>
              );
            })}
          </div>
          {unassignedUsers > 0 ? (
            <p className="admin-panel__note">
              {unassignedUsers.toLocaleString("en-US")}{" "}
              {unassignedUsers === 1 ? "account has" : "accounts have"} no active period yet.
            </p>
          ) : null}
        </section>

        <section className="admin-panel" aria-labelledby="admin-payment-review">
          <h2 id="admin-payment-review" className="admin-panel__title">
            Payment review
          </h2>
          <dl className="admin-kv-list">
            <div className="admin-kv-list__row">
              <dt>
                <Link
                  to="/admin/payments"
                  search={{ status: "pending" }}
                  className="admin-subtle-link"
                >
                  Pending checkouts
                </Link>
              </dt>
              <dd className="admin-tabular">
                {data.pendingCheckoutOrders.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="admin-kv-list__row">
              <dt>
                <Link
                  to="/admin/payments"
                  search={{ reconciliation: "pending_review" }}
                  className="admin-subtle-link"
                >
                  Needs reconciliation
                </Link>
              </dt>
              <dd
                className={
                  data.flaggedReconciliationOrders > 0
                    ? "admin-tabular admin-text-warning"
                    : "admin-tabular"
                }
              >
                {data.flaggedReconciliationOrders.toLocaleString("en-US")}
              </dd>
            </div>
          </dl>
          <div className="admin-panel__footer">
            <Link to="/admin/payments" className="admin-text-action">
              <span>View payments</span>
              <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      <section className="admin-section" aria-labelledby="admin-recent-activity">
        <div className="admin-section__head">
          <h2 id="admin-recent-activity" className="admin-section__title">
            Recent admin activity
          </h2>
        </div>

        {data.recentAuditLogs.length === 0 ? (
          <div className="admin-panel admin-panel--compact">
            <AdminEmptyState variant="compact" title="No administrative activity yet." />
          </div>
        ) : (
          <AdminTableSurface>
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Action</th>
                  <th scope="col">Administrator</th>
                  <th scope="col">Target</th>
                  <th scope="col" className="admin-col-num">
                    Delta
                  </th>
                  <th scope="col" className="admin-col-date">
                    Timestamp
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.recentAuditLogs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <span className="admin-cell-primary">{formatAuditAction(log.action)}</span>
                      {log.reason ? (
                        <span className="admin-cell-secondary admin-truncate" title={log.reason}>
                          {log.reason}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <span className="admin-truncate" title={log.actorEmail}>
                        {log.actorEmail}
                      </span>
                    </td>
                    <td>
                      {log.targetUserId ? (
                        <Link
                          to="/admin/users/$userId"
                          params={{ userId: log.targetUserId }}
                          className="admin-subtle-link admin-truncate"
                          title={log.targetEmail ?? log.targetUserId}
                        >
                          {log.targetEmail ?? log.targetUserId}
                        </Link>
                      ) : (
                        <span className="admin-muted">{log.targetEmail ?? "—"}</span>
                      )}
                    </td>
                    <td className="admin-col-num admin-tabular">
                      {log.creditDelta !== null ? formatSignedInteger(log.creditDelta) : "—"}
                    </td>
                    <td className="admin-col-date">
                      <span className="admin-cell-primary">
                        {formatShortUtcDate(log.createdAt)}
                      </span>
                      <span className="admin-cell-secondary">{formatUtcTime(log.createdAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTableSurface>
        )}
      </section>
    </AdminPage>
  );
}
