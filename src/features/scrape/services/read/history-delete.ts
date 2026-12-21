import type { Database } from "~/db/index.server";
import { processArtifactDeletions } from "~/features/scrape/services/artifacts/service";
import { deleteScrapeHistoryItem } from "~/features/scrape/services/read/history";
import {
  SCRAPE_HISTORY_BULK_DELETE_MAX_IDS,
  type ScrapeHistoryBulkDeleteResult,
  scrapeHistoryBulkDeleteInputSchema,
} from "~/features/scrape/types/history";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

export interface ScrapeHistoryBulkDeleteOutcome extends ScrapeHistoryBulkDeleteResult {
  cleanupPending: number;
}

export interface ScrapeHistoryEntryDeleteOutcome {
  deleted: boolean;
  cleanupPending: number;
}

async function drainDeletionOutbox(db: Database, store: ArtifactStore): Promise<number> {
  try {
    const result = await processArtifactDeletions(db, store);
    return result.failed;
  } catch {
    return 1;
  }
}

/**
 * Deletes many owner-scoped scrapes and drains the durable artifact deletion
 * outbox, reporting whether any stored object deletion remains pending retry.
 */
export async function deleteScrapeHistoryItemsWithCleanup(
  db: Database,
  store: ArtifactStore,
  userId: string,
  rawIds: unknown,
): Promise<ScrapeHistoryBulkDeleteOutcome> {
  const { ids } = scrapeHistoryBulkDeleteInputSchema.parse(rawIds);
  const unique = [...new Set(ids)].slice(0, SCRAPE_HISTORY_BULK_DELETE_MAX_IDS);
  const deletedIds: string[] = [];
  for (const id of unique) {
    if (await deleteScrapeHistoryItem(db, userId, id)) deletedIds.push(id);
  }
  const cleanupPending = deletedIds.length > 0 ? await drainDeletionOutbox(db, store) : 0;
  return {
    deleted: deletedIds.length,
    skipped: unique.length - deletedIds.length,
    deletedIds,
    cleanupPending,
  };
}

/**
 * Deletes many owner-scoped scrapes. Every id goes through the single-item
 * owner-scoped transaction, which soft-deletes the scrape and queues its
 * artifacts in the durable deletion outbox. Ids that are missing, foreign or
 * already deleted are reported as skipped without revealing which case applied,
 * and the outbox is drained best-effort so stored bytes do not linger.
 */
export async function deleteScrapeHistoryItems(
  db: Database,
  store: ArtifactStore,
  userId: string,
  rawIds: unknown,
): Promise<ScrapeHistoryBulkDeleteResult> {
  const { cleanupPending: _cleanupPending, ...result } = await deleteScrapeHistoryItemsWithCleanup(
    db,
    store,
    userId,
    rawIds,
  );
  return result;
}

export async function deleteScrapeHistoryEntryWithCleanup(
  db: Database,
  store: ArtifactStore,
  userId: string,
  scrapeId: string,
): Promise<ScrapeHistoryEntryDeleteOutcome> {
  const deleted = await deleteScrapeHistoryItem(db, userId, scrapeId);
  const cleanupPending = deleted ? await drainDeletionOutbox(db, store) : 0;
  return { deleted, cleanupPending };
}

/** Single-item deletion with the same owner scope and outbox drain as bulk. */
export async function deleteScrapeHistoryEntry(
  db: Database,
  store: ArtifactStore,
  userId: string,
  scrapeId: string,
): Promise<boolean> {
  const outcome = await deleteScrapeHistoryEntryWithCleanup(db, store, userId, scrapeId);
  return outcome.deleted;
}
