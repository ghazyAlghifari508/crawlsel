import { formatSignedInteger } from "./admin-format";
import { AdminDialog } from "./admin-page";

export interface PendingCreditAdjustment {
  type: "add" | "deduct";
  amount: number;
  delta: number;
  reason: string;
}

export function AdminCreditDialog({
  pending,
  targetName,
  targetEmail,
  currentAvailable,
  submitting,
  onCancel,
  onConfirm,
}: {
  pending: PendingCreditAdjustment | null;
  targetName: string;
  targetEmail: string;
  currentAvailable: number;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const resultingAvailable = pending ? currentAvailable + pending.delta : currentAvailable;

  return (
    <AdminDialog
      open={Boolean(pending)}
      title="Confirm credit adjustment"
      description="This action updates the active billing period and writes an immutable audit log entry."
      busy={submitting}
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            className="button-secondary"
            disabled={submitting}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={pending?.type === "deduct" ? "button-destructive" : "button-primary"}
            disabled={submitting}
            aria-busy={submitting}
            onClick={onConfirm}
          >
            {submitting ? "Applying…" : "Confirm adjustment"}
          </button>
        </>
      }
    >
      {pending ? (
        <dl className="admin-detail-list">
          <div className="admin-detail-list__row">
            <dt>Target account</dt>
            <dd>
              <span>{targetName}</span>
              <span className="admin-muted-block">{targetEmail}</span>
            </dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Adjustment type</dt>
            <dd>{pending.type === "add" ? "Add credits" : "Deduct credits"}</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Adjustment amount</dt>
            <dd className="admin-tabular">{formatSignedInteger(pending.delta)} credits</dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Available balance</dt>
            <dd className="admin-tabular">
              {currentAvailable.toLocaleString("en-US")} →{" "}
              {resultingAvailable.toLocaleString("en-US")}
            </dd>
          </div>
          <div className="admin-detail-list__row">
            <dt>Audit reason</dt>
            <dd>{pending.reason}</dd>
          </div>
        </dl>
      ) : null}
    </AdminDialog>
  );
}
