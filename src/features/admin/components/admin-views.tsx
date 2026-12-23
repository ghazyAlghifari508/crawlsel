import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type {
  AdminOverviewData,
  AdminScrapeJobItem,
  AdminUserListItem,
} from "~/features/admin/types";
import type { PlanId } from "~/features/billing/catalog";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";

function formatUtc(iso: string | null): string {
  if (!iso) return "—";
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

export function AdminOverviewView({ data }: { data: AdminOverviewData }) {
  return (
    <div className="billing-section" style={{ marginTop: 0 }}>
      <section className="pricing-grid" aria-label="Platform operational counts">
        <section className="billing-card">
          <h2 className="billing-card__title">Accounts &amp; Plans</h2>
          <dl className="pricing-specs" style={{ marginTop: "12px", marginBottom: 0 }}>
            <div className="pricing-specs__row">
              <dt>Total registered users</dt>
              <dd>{data.totalUsers}</dd>
            </div>
            <div className="pricing-specs__row">
              <dt>Active Free</dt>
              <dd>{data.activeFreeSubscriptions}</dd>
            </div>
            <div className="pricing-specs__row">
              <dt>Active Pro / Max</dt>
              <dd>
                {data.activePaidSubscriptions.pro} / {data.activePaidSubscriptions.max}
              </dd>
            </div>
          </dl>
        </section>

        <section className="billing-card">
          <h2 className="billing-card__title">Payments &amp; Review Queue</h2>
          <dl className="pricing-specs" style={{ marginTop: "12px", marginBottom: 0 }}>
            <div className="pricing-specs__row">
              <dt>Pending checkouts</dt>
              <dd>{data.pendingCheckoutOrders}</dd>
            </div>
            <div className="pricing-specs__row">
              <dt>Flagged for reconciliation</dt>
              <dd>{data.flaggedReconciliationOrders}</dd>
            </div>
          </dl>
          <div className="account-card__actions">
            <Link to="/admin/payments" className="button-secondary">
              Inspect payments
            </Link>
          </div>
        </section>

        <section className="billing-card">
          <h2 className="billing-card__title">Extraction Queue</h2>
          <dl className="pricing-specs" style={{ marginTop: "12px", marginBottom: 0 }}>
            <div className="pricing-specs__row">
              <dt>Active scrape jobs</dt>
              <dd>{data.totalActiveScrapeJobs}</dd>
            </div>
            <div className="pricing-specs__row">
              <dt>Failed in last 24h</dt>
              <dd>{data.totalFailedScrapeJobs24h}</dd>
            </div>
          </dl>
          <div className="account-card__actions">
            <Link to="/admin/jobs" className="button-secondary">
              View recent jobs
            </Link>
          </div>
        </section>
      </section>

      <section aria-labelledby="admin-recent-audit">
        <h2 id="admin-recent-audit" className="type-heading-sm" style={{ marginBottom: "12px" }}>
          Recent admin audit events
        </h2>
        {data.recentAuditLogs.length === 0 ? (
          <Notice>No administrator actions recorded yet.</Notice>
        ) : (
          <div className="billing-table-wrap">
            <table className="billing-table">
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>Admin</th>
                  <th>Action</th>
                  <th>Delta</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {data.recentAuditLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatUtc(log.createdAt)}</td>
                    <td>{log.actorEmail}</td>
                    <td>{log.action}</td>
                    <td>{log.creditDelta !== null ? log.creditDelta : "—"}</td>
                    <td>{log.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminUsersView({
  users,
  initialSearch,
  initialPlan,
}: {
  users: AdminUserListItem[];
  initialSearch?: string;
  initialPlan?: PlanId;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useState(initialSearch ?? "");
  const [plan, setPlan] = useState<string>(initialPlan ?? "");

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    void navigate({
      to: "/admin/users",
      search: {
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(plan ? { plan: plan as PlanId } : {}),
      },
    });
  }

  return (
    <div className="billing-section" style={{ marginTop: 0 }}>
      <form
        onSubmit={applyFilter}
        className="billing-summary-bar"
        aria-label="Filter users"
        style={{ marginBottom: 0 }}
      >
        <div className="billing-summary-bar__meta">
          <input
            aria-label="Search users by email or name"
            className="field"
            placeholder="Search email or name..."
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
          />
          <select
            aria-label="Filter by plan"
            className="field"
            value={plan}
            onChange={(e) => setPlan(e.currentTarget.value)}
          >
            <option value="">All plans</option>
            <option value="free">Free</option>
            <option value="pro">Pro</option>
            <option value="max">Max</option>
          </select>
        </div>
        <button type="submit" className="button-secondary">
          Apply filter
        </button>
      </form>

      {users.length === 0 ? (
        <Notice>No matching user accounts found.</Notice>
      ) : (
        <div className="billing-table-wrap">
          <table className="billing-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Plan</th>
                <th>Available Credits</th>
                <th>Used / Reserved</th>
                <th>Period End (UTC)</th>
                <th>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div>
                      <strong>{item.email}</strong> {item.isAdmin ? "(Admin)" : ""}
                    </div>
                    <div className="pricing-card__note">{item.name}</div>
                  </td>
                  <td>
                    <span className="status-pill status-pill--positive">
                      {item.activePlan?.toUpperCase() ?? "NONE"}
                    </span>
                  </td>
                  <td>{item.availableCredits.toLocaleString("en-US")}</td>
                  <td>
                    {item.consumedCredits.toLocaleString("en-US")} /{" "}
                    {item.reservedCredits.toLocaleString("en-US")}
                  </td>
                  <td>{formatUtc(item.periodEnd)}</td>
                  <td>
                    <Link
                      to="/admin/users/$userId"
                      params={{ userId: item.id }}
                      className="inline-link"
                    >
                      Manage credits
                    </Link>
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

export function AdminJobsView({
  jobs,
  initialMode,
  initialStatus,
  initialSearch,
}: {
  jobs: AdminScrapeJobItem[];
  initialMode?: ScrapeMode;
  initialStatus?: ScrapeStatus;
  initialSearch?: string;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useState(initialSearch ?? "");
  const [mode, setMode] = useState<string>(initialMode ?? "");
  const [status, setStatus] = useState<string>(initialStatus ?? "");

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    void navigate({
      to: "/admin/jobs",
      search: {
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(mode ? { mode: mode as ScrapeMode } : {}),
        ...(status ? { status: status as ScrapeStatus } : {}),
      },
    });
  }

  return (
    <div className="billing-section" style={{ marginTop: 0 }}>
      <Notice title="Read-only operational metadata">
        Inspects extraction state and failure codes without exposing private extracted content.
      </Notice>
      <form
        onSubmit={applyFilter}
        className="billing-summary-bar"
        aria-label="Filter jobs"
        style={{ marginBottom: 0 }}
      >
        <div className="billing-summary-bar__meta">
          <input
            aria-label="Search domain or owner email"
            className="field"
            placeholder="Domain or owner email..."
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
          />
          <select
            aria-label="Filter by mode"
            className="field"
            value={mode}
            onChange={(e) => setMode(e.currentTarget.value)}
          >
            <option value="">All modes</option>
            <option value="design">DESIGN.md</option>
            <option value="html">HTML</option>
            <option value="crawl">Crawl</option>
            <option value="images">Images</option>
          </select>
          <select
            aria-label="Filter by status"
            className="field"
            value={status}
            onChange={(e) => setStatus(e.currentTarget.value)}
          >
            <option value="">All statuses</option>
            <option value="queued">Queued</option>
            <option value="capturing">Capturing</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
        </div>
        <button type="submit" className="button-secondary">
          Apply filter
        </button>
      </form>

      {jobs.length === 0 ? (
        <Notice>No matching extraction jobs found.</Notice>
      ) : (
        <div className="billing-table-wrap">
          <table className="billing-table">
            <thead>
              <tr>
                <th>Owner</th>
                <th>Domain &amp; URL</th>
                <th>Mode</th>
                <th>Status</th>
                <th>Failure Code</th>
                <th>Updated (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>{job.ownerEmail}</td>
                  <td>
                    <div>
                      <strong>{job.domain}</strong>
                    </div>
                    <div className="pricing-card__note">{job.sourceUrl}</div>
                  </td>
                  <td>{job.mode}</td>
                  <td>{job.status}</td>
                  <td>{job.errorDetail ?? "—"}</td>
                  <td>{formatUtc(job.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
