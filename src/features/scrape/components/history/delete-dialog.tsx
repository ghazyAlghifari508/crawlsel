import { copy } from "~/config/copy";

export type DeleteRequest = { kind: "single"; id: string } | { kind: "bulk"; count: number };

/** Confirmation is a real dialog with a labelled heading and a busy state. */
export function DeleteDialog({
  request,
  deleting,
  onCancel,
  onConfirm,
}: {
  request: DeleteRequest | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!request) return null;
  const bulk = request.kind === "bulk";
  return (
    <div className="dialog-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        className="dialog"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !deleting) onCancel();
        }}
      >
        <h2 id="delete-dialog-title" className="dialog__title">
          {bulk ? copy.history.deleteBulkTitle : copy.history.deleteTitle}
        </h2>
        <p className="dialog__body">
          {bulk ? copy.history.deleteBulkBody : copy.history.deleteBody}
          {bulk ? ` (${request.count})` : ""}
        </p>
        <div className="dialog__actions">
          <button type="button" className="button-secondary" onClick={onCancel} disabled={deleting}>
            {copy.history.cancel}
          </button>
          <button type="button" className="button-primary" onClick={onConfirm} disabled={deleting}>
            {deleting ? copy.history.deleting : copy.history.confirmDelete}
          </button>
        </div>
      </div>
    </div>
  );
}
