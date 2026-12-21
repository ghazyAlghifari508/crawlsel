import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { copy } from "~/config/copy";
import { useHistorySelection } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { prepareHistorySelection } from "~/features/scrape/services/server/loaders";
import { deleteScrapeItem, deleteScrapeItems } from "~/features/scrape/services/server/mutations";
import {
  historyFilterKey,
  resolvePageAfterBulkDelete,
  resolvePageAfterDelete,
  type ScrapeHistorySearch,
  toScrapeHistorySearchParams,
} from "~/features/scrape/types/history";
import type { DeleteRequest } from "./delete-dialog";
import { HistoryList } from "./history-list";

function formatSingleDeleteMessage(deleted: boolean, cleanupPending: number): string {
  if (!deleted) {
    return copy.history.deleteOutcomeMissing;
  }
  return cleanupPending > 0 ? copy.history.deleteOutcomeOnePending : copy.history.deleteOutcomeOne;
}

function formatBulkDeleteMessage(
  deleted: number,
  requested: number,
  skipped: number,
  cleanupPending: number,
): { text: string; tone: "info" | "error" } {
  if (deleted === 0) {
    return {
      text: copy.history.deleteOutcomeBulkPartial(0, requested, skipped),
      tone: "error",
    };
  }
  const base =
    skipped > 0
      ? copy.history.deleteOutcomeBulkPartial(deleted, requested, skipped)
      : copy.history.deleteOutcomeBulk(deleted);
  if (cleanupPending > 0) {
    return {
      text: `${base} ${copy.history.deleteOutcomeCleanupPending}`,
      tone: "info",
    };
  }
  return { text: base, tone: "info" };
}

export function HistoryView({
  search,
  items,
  total,
}: {
  search: ScrapeHistorySearch;
  items: ScrapeHistoryItem[];
  total: number;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const isNavigating = useRouterState({ select: (state) => state.isLoading });
  const selection = useHistorySelection(historyFilterKey(search));
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  function onSearchChange(next: ScrapeHistorySearch) {
    void navigate({ to: "/scrape/history", search: toScrapeHistorySearchParams(next) });
  }

  async function handleUnauthenticated() {
    router.clearCache();
    await router.invalidate();
  }

  async function onSelectFiltered() {
    if (preparing || deleting) return;
    setPreparing(true);
    try {
      const loaded = await prepareHistorySelection({ data: search });
      if (loaded.kind === "unauthenticated") {
        await handleUnauthenticated();
        return;
      }
      selection.applyFiltered(loaded.selection);
    } catch {
      setMessage({ text: "The selection could not be prepared. Try again.", tone: "error" });
    } finally {
      setPreparing(false);
    }
  }

  async function confirmDelete() {
    if (!deleteRequest || deleting) return;
    setDeleting(true);
    try {
      if (deleteRequest.kind === "single") {
        const outcome = await deleteScrapeItem({ data: deleteRequest.id });
        if (outcome.kind === "unauthenticated") {
          await handleUnauthenticated();
          return;
        }
        if (selection.ids.has(deleteRequest.id)) {
          selection.replace([...selection.ids].filter((id) => id !== deleteRequest.id));
        }
        const nextPage = outcome.deleted
          ? resolvePageAfterDelete(total, search.page, search.pageSize)
          : search.page;
        if (nextPage !== search.page) {
          onSearchChange({ ...search, page: nextPage });
        } else {
          await router.invalidate();
        }
        setMessage({
          text: formatSingleDeleteMessage(outcome.deleted, outcome.cleanupPending),
          tone: outcome.deleted ? "info" : "error",
        });
      } else {
        const ids = [...selection.ids];
        const outcome = await deleteScrapeItems({ data: { ids } });
        if (outcome.kind === "unauthenticated") {
          await handleUnauthenticated();
          return;
        }
        const { result, cleanupPending } = outcome;
        const deletedIds = new Set(result.deletedIds);
        const remaining = ids.filter((id) => !deletedIds.has(id));
        if (remaining.length > 0) selection.replace(remaining);
        else selection.clear();
        const nextPage = resolvePageAfterBulkDelete(
          total,
          result.deleted,
          search.page,
          search.pageSize,
        );
        if (nextPage !== search.page) onSearchChange({ ...search, page: nextPage });
        else await router.invalidate();
        setMessage(
          formatBulkDeleteMessage(result.deleted, ids.length, result.skipped, cleanupPending),
        );
      }
    } catch {
      setMessage({ text: "Deleting failed. Try again.", tone: "error" });
    } finally {
      setDeleting(false);
      setDeleteRequest(null);
    }
  }

  return (
    <section className="history-page">
      <header className="history-page__head">
        <p className="eyebrow">History</p>
        <h1 className="type-heading-lg">{copy.history.heading}</h1>
        <p className="type-body">{copy.history.lead}</p>
      </header>
      <HistoryList
        search={search}
        items={items}
        total={total}
        selection={selection}
        loading={isNavigating}
        onSearchChange={onSearchChange}
        onSelectFiltered={() => void onSelectFiltered()}
        onDelete={setDeleteRequest}
        deleteRequest={deleteRequest}
        deleting={deleting}
        onCancelDelete={() => setDeleteRequest(null)}
        onConfirmDelete={() => void confirmDelete()}
        message={message}
        preparing={preparing}
      />
    </section>
  );
}
