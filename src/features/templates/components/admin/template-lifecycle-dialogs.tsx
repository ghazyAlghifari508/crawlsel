import { AdminDialog } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { PublicationIssue } from "~/features/templates/services/errors";

export function PublishTemplateDialog({
  open,
  templateName,
  busy,
  error,
  issues,
  onClose,
  onConfirm,
}: {
  open: boolean;
  templateName: string;
  busy: boolean;
  error: string | null;
  issues: readonly PublicationIssue[];
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AdminDialog
      open={open}
      title="Publish template"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button-primary" disabled={busy} onClick={onConfirm}>
            {busy ? "Publishing…" : "Publish"}
          </button>
        </>
      }
    >
      <div className="admin-dialog-stack">
        <p className="admin-tpl-dialog-lead">{templateName}</p>
        <p className="admin-tpl-dialog-text">
          This template will appear in the public Templates catalog. Its protected resources will be
          available according to the existing access policy.
        </p>
        {error ? (
          <Notice tone="error" title={error}>
            {issues.length > 0 ? (
              <ul className="admin-tpl-issue-list">
                {issues.map((issue) => (
                  <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
      </div>
    </AdminDialog>
  );
}

export function UnpublishTemplateDialog({
  open,
  templateName,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  templateName: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AdminDialog
      open={open}
      title="Unpublish template"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button-secondary" disabled={busy} onClick={onConfirm}>
            {busy ? "Unpublishing…" : "Unpublish"}
          </button>
        </>
      }
    >
      <div className="admin-dialog-stack">
        <p className="admin-tpl-dialog-lead">{templateName}</p>
        <p className="admin-tpl-dialog-text">
          This template will no longer appear in the public catalog. Its resources will remain
          available to authorized administrators.
        </p>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </AdminDialog>
  );
}

export function DeleteTemplateDialog({
  open,
  templateName,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  templateName: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AdminDialog
      open={open}
      title="Delete template"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button-destructive" disabled={busy} onClick={onConfirm}>
            {busy ? "Deleting…" : "Delete"}
          </button>
        </>
      }
    >
      <div className="admin-dialog-stack">
        <p className="admin-tpl-dialog-lead">Delete {templateName}?</p>
        <p className="admin-tpl-dialog-text">
          This removes the template from the catalog and admin list. Stored resources follow the
          configured retention policy; its slug stays reserved.
        </p>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </AdminDialog>
  );
}
