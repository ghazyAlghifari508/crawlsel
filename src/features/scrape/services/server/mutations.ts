import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import {
  deleteScrapeHistoryEntryWithCleanup,
  deleteScrapeHistoryItemsWithCleanup,
} from "~/features/scrape/services/read/history-delete";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import {
  type ScrapeHistoryBulkDeleteResult,
  scrapeHistoryBulkDeleteInputSchema,
} from "~/features/scrape/types/history";
import { AuthenticationError } from "~/lib/errors";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

const scrapeIdSchema = z.string().min(1).max(64);

function artifacts() {
  return createArtifactStore(resolveArtifactStoreConfig(getServerEnv()));
}

export type DeleteSingleScrapeOutcome =
  { kind: "deleted"; deleted: boolean; cleanupPending: number } | { kind: "unauthenticated" };

export type DeleteBulkScrapeOutcome =
  | { kind: "deleted"; result: ScrapeHistoryBulkDeleteResult; cleanupPending: number }
  | { kind: "unauthenticated" };

/** Deletes one owner-scoped scrape and drains its artifact outbox best-effort. */
export const deleteScrapeItem = createServerFn({ method: "POST" })
  .validator((id: unknown) => scrapeIdSchema.parse(id))
  .handler(async ({ data: id }): Promise<DeleteSingleScrapeOutcome> => {
    try {
      const user = await requireRequestUser();
      const outcome = await deleteScrapeHistoryEntryWithCleanup(getDb(), artifacts(), user.id, id);
      return { kind: "deleted", ...outcome };
    } catch (error) {
      if (error instanceof AuthenticationError) {
        return { kind: "unauthenticated" };
      }
      throw error;
    }
  });

/** Bulk deletion; foreign or missing ids are skipped without disclosure. */
export const deleteScrapeItems = createServerFn({ method: "POST" })
  .validator((raw: unknown) => scrapeHistoryBulkDeleteInputSchema.parse(raw))
  .handler(async ({ data }): Promise<DeleteBulkScrapeOutcome> => {
    try {
      const user = await requireRequestUser();
      const { cleanupPending, ...result } = await deleteScrapeHistoryItemsWithCleanup(
        getDb(),
        artifacts(),
        user.id,
        data,
      );
      return { kind: "deleted", result, cleanupPending };
    } catch (error) {
      if (error instanceof AuthenticationError) {
        return { kind: "unauthenticated" };
      }
      throw error;
    }
  });
