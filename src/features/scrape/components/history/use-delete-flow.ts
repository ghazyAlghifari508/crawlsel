import { useRef, useState } from "react";
import { copy } from "~/config/copy";
import {
  type DeleteBulkScrapeOutcome,
  type DeleteSingleScrapeOutcome,
  deleteScrapeItem,
  deleteScrapeItems,
} from "~/features/scrape/services/server/mutations";
import type { DeleteRequest } from "~/features/scrape/types/history";

export type DeleteFlowResult =
  | { kind: "single"; outcome: Exclude<DeleteSingleScrapeOutcome, { kind: "unauthenticated" }> }
  | { kind: "bulk"; outcome: Exclude<DeleteBulkScrapeOutcome, { kind: "unauthenticated" }> };

/**
 * One confirmation/mutation flow for every extraction deletion surface.
 * History and the sidebar share the same dialog request, owner-scoped server
 * mutations, busy guard, unauthenticated handling and error contract.
 */
export function useDeleteFlow({
  onUnauthenticated,
  onDeleted,
  onError,
}: {
  onUnauthenticated: () => Promise<void> | void;
  /** Runs after a successful mutation; an optional message is shown as the flow error. */
  onDeleted?: (
    request: DeleteRequest,
    result: DeleteFlowResult,
  ) => Promise<string | undefined> | string | undefined;
  /** Called when the mutation throws; the flow also exposes the error state. */
  onError?: (message: string) => void;
}) {
  const [request, setRequest] = useState<DeleteRequest | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  function requestDelete(next: DeleteRequest) {
    if (busy.current) return;
    setError(null);
    setRequest(next);
  }

  function cancelDelete() {
    if (busy.current) return;
    setRequest(null);
    setError(null);
  }

  async function confirmDelete() {
    if (!request || busy.current) return;
    const current = request;
    busy.current = true;
    setDeleting(true);
    setError(null);
    try {
      if (current.kind === "single") {
        const outcome = await deleteScrapeItem({ data: current.id });
        if (outcome.kind === "unauthenticated") {
          await onUnauthenticated();
          return;
        }
        const message = await onDeleted?.(current, { kind: "single", outcome });
        if (message) setError(message);
      } else {
        const outcome = await deleteScrapeItems({ data: { ids: current.ids } });
        if (outcome.kind === "unauthenticated") {
          await onUnauthenticated();
          return;
        }
        const message = await onDeleted?.(current, { kind: "bulk", outcome });
        if (message) setError(message);
      }
    } catch {
      setError(copy.history.deleteFailed);
      onError?.(copy.history.deleteFailed);
    } finally {
      busy.current = false;
      setDeleting(false);
      setRequest(null);
    }
  }

  return { request, deleting, error, requestDelete, cancelDelete, confirmDelete };
}
