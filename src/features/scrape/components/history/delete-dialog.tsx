import { useEffect, useRef } from "react";
import { copy } from "~/config/copy";

export type DeleteRequest =
  { kind: "single"; id: string; label?: string } | { kind: "bulk"; count: number };

/** Confirmation is a real dialog with a labelled heading, busy state, and focus restoration. */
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
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!request) return undefined;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [request]);

  useEffect(() => {
    if (!request) return undefined;
    function handlePointerDown(event: PointerEvent) {
      if (deleting) return;
      const target = event.target;
      if (target instanceof Node && !dialogRef.current?.contains(target)) {
        onCancel();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [request, deleting, onCancel]);

  if (!request) return null;
  const bulk = request.kind === "bulk";
  const title = bulk
    ? copy.history.deleteBulkTitle
    : request.label
      ? copy.history.deleteTitleFor(request.label)
      : copy.history.deleteTitle;

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-description"
        className="dialog"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !deleting) {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <h2 id="delete-dialog-title" className="dialog__title">
          {title}
        </h2>
        <p id="delete-dialog-description" className="dialog__body">
          {bulk ? copy.history.deleteBulkBody : copy.history.deleteBody}
          {bulk ? ` (${request.count})` : ""}
        </p>
        <div className="dialog__actions">
          <button
            ref={cancelRef}
            type="button"
            className="button-secondary"
            onClick={onCancel}
            disabled={deleting}
          >
            {copy.history.cancel}
          </button>
          <button
            type="button"
            className="button-primary"
            onClick={onConfirm}
            disabled={deleting}
            aria-busy={deleting}
          >
            {deleting ? copy.history.deleting : copy.history.confirmDelete}
          </button>
        </div>
      </div>
    </div>
  );
}
