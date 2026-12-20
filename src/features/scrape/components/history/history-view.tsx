import { useNavigate, useRouter } from "@tanstack/react-router";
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
  const selection = useHistorySelection(historyFilterKey(search));
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  function onSearchChange(next: ScrapeHistorySearch) {
    void navigate({ to: "/scrape/history", search: toScrapeHistorySearchParams(next) });
  }

  async function onSelectFiltered() {
    setPreparing(true);
    try {
      selection.applyFiltered(await prepareHistorySelection({ data: search }));
    } catch {
      setMessage({ text: "The selection could not be prepared. Try again.", tone: "error" });
    } finally {
      setPreparing(false);
    }
  }

  async function confirmDelete() {
    if (!deleteRequest) return;
    setDeleting(true);
    try {
      if (deleteRequest.kind === "single") {
        await deleteScrapeItem({ data: deleteRequest.id });
        const nextPage = resolvePageAfterDelete(total, search.page, search.pageSize);
        if (nextPage !== search.page) {
          onSearchChange({ ...search, page: nextPage });
        } else {
          await router.invalidate();
        }
        setMessage({ text: "The extraction was deleted.", tone: "info" });
      } else {
        const ids = [...selection.ids];
        const result = await deleteScrapeItems({ data: { ids } });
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
        setMessage({
          text: `${result.deleted} of ${ids.length} extractions deleted. ${result.skipped} were already gone.`,
          tone: "info",
        });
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
        onSearchChange={onSearchChange}
        onSelectFiltered={() => void onSelectFiltered()}
        onDelete={setDeleteRequest}
        deleteRequest={deleteRequest}
        deleting={deleting}
        onCancelDelete={() => setDeleteRequest(null)}
        onConfirmDelete={() => void confirmDelete()}
        message={message}
        preparing={preparing}
        detailHref={(id) => `/scrape/${encodeURIComponent(id)}`}
      />
    </section>
  );
}
