import type { Database } from "~/db/index.server";
import { processArtifactDeletions } from "~/features/scrape/services/artifacts/service";
import { deleteScrapeHistoryItem } from "~/features/scrape/services/read/history";
import {
  SCRAPE_HISTORY_BULK_DELETE_MAX_IDS,
  type ScrapeHistoryBulkDeleteResult,
  scrapeHistoryBulkDeleteInputSchema,
} from "~/features/scrape/types/history";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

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
  const { ids } = scrapeHistoryBulkDeleteInputSchema.parse(rawIds);
  const unique = [...new Set(ids)].slice(0, SCRAPE_HISTORY_BULK_DELETE_MAX_IDS);
  const deletedIds: string[] = [];
  for (const id of unique) {
    if (await deleteScrapeHistoryItem(db, userId, id)) deletedIds.push(id);
  }
  if (deletedIds.length > 0) {
    await processArtifactDeletions(db, store).catch(() => undefined);
  }
  return {
    deleted: deletedIds.length,
    skipped: unique.length - deletedIds.length,
    deletedIds,
  };
}

/** Single-item deletion with the same owner scope and outbox drain as bulk. */
export async function deleteScrapeHistoryEntry(
  db: Database,
  store: ArtifactStore,
  userId: string,
  scrapeId: string,
): Promise<boolean> {
  const deleted = await deleteScrapeHistoryItem(db, userId, scrapeId);
  if (deleted) await processArtifactDeletions(db, store).catch(() => undefined);
  return deleted;
}
