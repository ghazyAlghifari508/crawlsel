import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { copy } from "~/config/copy";
import { useHistorySelection } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { prepareHistorySelection } from "~/features/scrape/services/server/loaders";
import {
  type DeleteRequest,
  historyFilterKey,
  resolvePageAfterBulkDelete,
  resolvePageAfterDelete,
  type ScrapeHistorySearch,
  toScrapeHistorySearchParams,
} from "~/features/scrape/types/history";
import { HistoryList } from "./history-list";
import { HistoryPageHeader } from "./history-page-header";
import { type DeleteFlowResult, useDeleteFlow } from "./use-delete-flow";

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
  hasHistory,
}: {
  search: ScrapeHistorySearch;
  items: ScrapeHistoryItem[];
  total: number;
  hasHistory: boolean;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const isNavigating = useRouterState({ select: (state) => state.isLoading });
  const selection = useHistorySelection(historyFilterKey(search));
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const flow = useDeleteFlow({
    onUnauthenticated: handleUnauthenticated,
    onDeleted: handleDeleted,
    onError: (text) => setMessage({ text, tone: "error" }),
  });

  function onSearchChange(next: ScrapeHistorySearch) {
    void navigate({ to: "/scrape/history", search: toScrapeHistorySearchParams(next) });
  }

  async function handleUnauthenticated() {
    router.clearCache();
    await router.invalidate();
  }

  async function refreshAfterDelete(nextSearch: ScrapeHistorySearch | null) {
    if (nextSearch) {
      await navigate({
        to: "/scrape/history",
        search: toScrapeHistorySearchParams(nextSearch),
      });
    }
    await router.invalidate();
  }

  async function handleDeleted(
    request: DeleteRequest,
    result: DeleteFlowResult,
  ): Promise<string | undefined> {
    if (result.kind === "single") {
      if (request.kind !== "single") return undefined;
      const outcome = result.outcome;
      if (selection.ids.has(request.id)) {
        selection.replace([...selection.ids].filter((id) => id !== request.id));
      }
      const nextPage = outcome.deleted
        ? resolvePageAfterDelete(total, search.page, search.pageSize)
        : search.page;
      await refreshAfterDelete(nextPage !== search.page ? { ...search, page: nextPage } : null);
      setMessage({
        text: formatSingleDeleteMessage(outcome.deleted, outcome.cleanupPending),
        tone: outcome.deleted ? "info" : "error",
      });
      return undefined;
    }
    if (request.kind !== "bulk") return undefined;
    const ids = request.ids;
    const { result: bulkResult, cleanupPending } = result.outcome;
    const deletedIds = new Set(bulkResult.deletedIds);
    const remaining = ids.filter((id) => !deletedIds.has(id));
    if (remaining.length > 0) selection.replace(remaining);
    else selection.clear();
    const nextPage = resolvePageAfterBulkDelete(
      total,
      bulkResult.deleted,
      search.page,
      search.pageSize,
    );
    await refreshAfterDelete(nextPage !== search.page ? { ...search, page: nextPage } : null);
    setMessage(
      formatBulkDeleteMessage(bulkResult.deleted, ids.length, bulkResult.skipped, cleanupPending),
    );
    return undefined;
  }

  async function onSelectFiltered() {
    if (preparing || flow.deleting) return;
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

  return (
    <section className="history-page workspace-page">
      <HistoryPageHeader />
      <HistoryList
        search={search}
        items={items}
        total={total}
        hasHistory={hasHistory}
        selection={selection}
        loading={isNavigating}
        onSearchChange={onSearchChange}
        onSelectFiltered={() => void onSelectFiltered()}
        onDelete={flow.requestDelete}
        deleteRequest={flow.request}
        deleting={flow.deleting}
        onCancelDelete={flow.cancelDelete}
        onConfirmDelete={() => void flow.confirmDelete()}
        message={message}
        preparing={preparing}
      />
    </section>
  );
}
