import type { AdminScrapeJobItem } from "~/features/admin/types";
import { scrapeModeCompactLabel } from "~/features/scrape/types/modes";
import { formatUtc } from "./admin-format";
import { AdminDialog } from "./admin-page";

export function AdminJobDetailDialog({
  job,
  onClose,
}: {
  job: AdminScrapeJobItem | null;
  onClose: () => void;
}) {
  return (
    <AdminDialog
      open={Boolean(job)}
      title="Job details"
      description="Operational metadata only. Private extracted content and artifacts remain protected."
      wide
      onClose={onClose}
      footer={
        <button type="button" className="button-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {job ? (
        <dl className="admin-detail-list">
          <div className="admin-detail-list__row">
            <dt>Job ID</dt>
            <dd className="admin-mono">{job.id}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Domain</dt>
            <dd>{job.domain}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Redacted URL</dt>
            <dd className="admin-mono admin-break-all">{job.sourceUrl || "—"}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Owner</dt>
            <dd>{job.ownerEmail}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Mode</dt>
            <dd>{scrapeModeCompactLabel(job.mode)}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Status</dt>
            <dd className="admin-capitalize">{job.status}</dd>
          </div>
          {job.errorDetail ? (
            <div className="admin-detail-list__row">
              <dt>Failure code</dt>
              <dd className="admin-mono admin-text-danger admin-break-all">{job.errorDetail}</dd>
            </div>
          ) : null}
          <div className="admin-detail-list__row">
            <dt>Created (UTC)</dt>
            <dd>{formatUtc(job.createdAt)}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Updated (UTC)</dt>
            <dd>{formatUtc(job.updatedAt)}</dd>
          </div>
        </dl>
      ) : null}
    </AdminDialog>
  );
}
