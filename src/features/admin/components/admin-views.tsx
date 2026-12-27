import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from "~/components/ui/empty-state";
import type { AdminOverviewData, AdminScrapeJobItem } from "~/features/admin/types";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";
import { formatUtc } from "./admin-format";

export function AdminOverviewView({ data }: { data: AdminOverviewData }) {
  return (
    <div className="billing-section admin-section">
      <section className="pricing-grid" aria-label="Platform operational counts">
        <section className="billing-card">
          <h2 className="billing-card__title">Accounts &amp; Plans</h2>
          <dl className="pricing-specs admin-specs">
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
          <dl className="pricing-specs admin-specs">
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
          <dl className="pricing-specs admin-specs">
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
        <h2 id="admin-recent-audit" className="type-heading-sm admin-section__title">
          Recent admin audit events
        </h2>
        {data.recentAuditLogs.length === 0 ? (
          <EmptyState variant="compact">
            <EmptyStateDescription>No administrator actions recorded yet.</EmptyStateDescription>
          </EmptyState>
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
  const activeFilters = Boolean((initialSearch ?? "").trim() || initialMode || initialStatus);

  function clearFilters() {
    setSearch("");
    setMode("");
    setStatus("");
    void navigate({ to: "/admin/jobs", search: {} });
  }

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
    <div className="billing-section admin-section">
      <Notice title="Read-only operational metadata">
        Inspects extraction state and failure codes without exposing private extracted content.
      </Notice>
      <form
        onSubmit={applyFilter}
        className="billing-summary-bar admin-toolbar"
        aria-label="Filter jobs"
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
        <EmptyState variant="compact">
          <EmptyStateTitle as="h2">
            {activeFilters ? "No matching extraction jobs" : "No extraction jobs yet"}
          </EmptyStateTitle>
          <EmptyStateDescription>
            {activeFilters
              ? "Try a different search, mode or status filter."
              : "Extraction jobs will appear here once users run them."}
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
