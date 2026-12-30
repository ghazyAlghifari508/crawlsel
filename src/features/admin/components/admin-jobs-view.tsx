import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  AlertCircle,
  Check,
  ChevronRight,
  Clock,
  Info,
  LoaderCircle,
  Search,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Popover } from "~/components/ui/knowns/popover";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import type { AdminPage as AdminPageData, AdminScrapeJobItem } from "~/features/admin/types";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import { scrapeModeCompactLabel } from "~/features/scrape/types/modes";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";
import { formatShortUtcDate, formatUtcTime } from "./admin-format";
import { AdminJobDetailDialog } from "./admin-job-detail-dialog";
import {
  AdminEmptyState,
  AdminFilterToolbar,
  AdminPage,
  AdminPageHeader,
  AdminPagination,
  AdminTableSkeleton,
  AdminTableSurface,
} from "./admin-page";

const JOB_STATUS_LABELS: Record<ScrapeStatus, string> = {
  queued: "Queued",
  capturing: "Capturing",
  extracting: "Extracting",
  generating: "Generating",
  saving: "Saving",
  completed: "Completed",
  failed: "Failed",
};

function AdminJobStatus({ status }: { status: ScrapeStatus }) {
  if (status === "completed") {
    return (
      <span className="admin-status">
        <Check size={15} strokeWidth={2} aria-hidden="true" />
        <span>{JOB_STATUS_LABELS.completed}</span>
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="admin-status admin-status--danger">
        <AlertCircle size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>{JOB_STATUS_LABELS.failed}</span>
      </span>
    );
  }
  if (status === "queued") {
    return (
      <span className="admin-status">
        <Clock size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>{JOB_STATUS_LABELS.queued}</span>
      </span>
    );
  }
  return (
    <span className="admin-status admin-status--active">
      <LoaderCircle size={15} strokeWidth={2} className="spin" aria-hidden="true" />
      <span>{JOB_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function AdminJobsView({
  data,
  initialMode,
  initialStatus,
  initialSearch,
}: {
  data: AdminPageData<AdminScrapeJobItem>;
  initialMode?: ScrapeMode;
  initialStatus?: ScrapeStatus;
  initialSearch?: string;
}) {
  const navigate = useNavigate();
  const loading = useRouterState({
    select: (state) =>
      state.status === "pending" && state.location.pathname.startsWith("/admin/jobs"),
  });
  const [search, setSearch] = useState(initialSearch ?? "");
  const [selectedJob, setSelectedJob] = useState<AdminScrapeJobItem | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeFilters = Boolean((initialSearch ?? "").trim() || initialMode || initialStatus);

  useEffect(() => {
    setSearch(initialSearch ?? "");
  }, [initialSearch]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  function updateQuery(next: {
    search?: string;
    mode?: ScrapeMode;
    status?: ScrapeStatus;
    page?: number;
  }) {
    const cleanSearch = next.search?.trim();
    void navigate({
      to: "/admin/jobs",
      search: {
        ...(cleanSearch ? { search: cleanSearch } : {}),
        ...(next.mode ? { mode: next.mode } : {}),
        ...(next.status ? { status: next.status } : {}),
        ...(next.page && next.page > 1 ? { page: next.page } : {}),
      },
    });
  }

  function handleSearchChange(value: string) {
    setSearch(value);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      updateQuery({ search: value, mode: initialMode, status: initialStatus, page: 1 });
    }, 300);
  }

  function clearFilters() {
    clearTimeout(timerRef.current);
    setSearch("");
    void navigate({ to: "/admin/jobs", search: {} });
  }

  return (
    <AdminPage>
      <AdminPageHeader
        title="Extraction jobs"
        actions={
          <Tooltip content="Operational metadata info" side="bottom">
            <Popover
              side="bottom"
              align="end"
              aria-label="Operational metadata information"
              className="admin-info-popover"
              trigger={
                <button
                  type="button"
                  className="admin-icon-btn"
                  aria-label="Operational metadata information"
                >
                  <Info size={16} strokeWidth={1.75} aria-hidden="true" />
                </button>
              }
            >
              <p className="admin-info-popover__title">Read-only operational metadata</p>
              <p className="admin-info-popover__body">
                Administrative job inspection provides operational metadata without exposing private
                extracted content.
              </p>
            </Popover>
          </Tooltip>
        }
      />

      <AdminFilterToolbar label="Filter extraction jobs">
        <div className="admin-search">
          <Search size={16} strokeWidth={1.75} className="admin-search__icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search domain or owner email"
            className="field admin-search__input"
            placeholder="Domain or owner email..."
            value={search}
            onChange={(event) => handleSearchChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                clearTimeout(timerRef.current);
                updateQuery({ search, mode: initialMode, status: initialStatus, page: 1 });
              }
            }}
          />
        </div>
        <select
          aria-label="Filter by mode"
          className="field admin-select"
          value={initialMode ?? ""}
          onChange={(event) => {
            clearTimeout(timerRef.current);
            updateQuery({
              search,
              mode: (event.currentTarget.value || undefined) as ScrapeMode | undefined,
              status: initialStatus,
              page: 1,
            });
          }}
        >
          <option value="">All modes</option>
          <option value="html">HTML</option>
          <option value="design">DESIGN.md</option>
          <option value="images">Images</option>
          <option value="crawl">Crawl</option>
        </select>
        <select
          aria-label="Filter by status"
          className="field admin-select"
          value={initialStatus ?? ""}
          onChange={(event) => {
            clearTimeout(timerRef.current);
            updateQuery({
              search,
              mode: initialMode,
              status: (event.currentTarget.value || undefined) as ScrapeStatus | undefined,
              page: 1,
            });
          }}
        >
          <option value="">All statuses</option>
          <option value="queued">Queued</option>
          <option value="capturing">Capturing</option>
          <option value="extracting">Extracting</option>
          <option value="generating">Generating</option>
          <option value="saving">Saving</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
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
              <th scope="col">Website</th>
              <th scope="col">Mode</th>
              <th scope="col">Status</th>
              <th scope="col" className="admin-col-date">
                Updated
              </th>
              <th scope="col" className="admin-col-actions">
                <span className="visually-hidden">View</span>
              </th>
            </tr>
          </thead>
          {loading ? (
            <AdminTableSkeleton columns={5} rows={Math.min(Math.max(data.items.length, 3), 6)} />
          ) : data.items.length > 0 ? (
            <tbody>
              {data.items.map((job) => (
                <tr key={job.id}>
                  <td>
                    <span className="admin-cell-primary admin-truncate" title={job.sourceUrl}>
                      {job.domain}
                    </span>
                    <span className="admin-cell-secondary admin-truncate" title={job.ownerEmail}>
                      {job.ownerEmail}
                    </span>
                  </td>
                  <td>
                    <span className="admin-mode-cell">
                      <ModeIcon mode={job.mode} size={15} />
                      <span>{scrapeModeCompactLabel(job.mode)}</span>
                    </span>
                  </td>
                  <td>
                    <AdminJobStatus status={job.status} />
                    {job.errorDetail ? (
                      <span
                        className="admin-cell-secondary admin-mono admin-truncate"
                        title={job.errorDetail}
                      >
                        {job.errorDetail}
                      </span>
                    ) : null}
                  </td>
                  <td className="admin-col-date">
                    <span className="admin-cell-primary">{formatShortUtcDate(job.updatedAt)}</span>
                    <span className="admin-cell-secondary">{formatUtcTime(job.updatedAt)}</span>
                  </td>
                  <td className="admin-col-actions">
                    <button
                      type="button"
                      className="admin-icon-btn"
                      aria-label={`View job details for ${job.domain}`}
                      onClick={() => setSelectedJob(job)}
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
              media={<Activity size={20} strokeWidth={1.75} />}
              title="No extraction jobs yet"
              description="Extraction jobs will appear here once users run them."
            />
          )
        ) : null}
      </AdminTableSurface>

      <AdminPagination
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        pageCount={data.pageCount}
        itemLabel={data.total === 1 ? "job" : "jobs"}
        pending={loading}
        onPageChange={(page) =>
          updateQuery({
            search: initialSearch,
            mode: initialMode,
            status: initialStatus,
            page,
          })
        }
      />

      <AdminJobDetailDialog job={selectedJob} onClose={() => setSelectedJob(null)} />
    </AdminPage>
  );
}
