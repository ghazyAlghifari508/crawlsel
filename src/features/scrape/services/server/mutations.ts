import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import {
  deleteScrapeHistoryEntry,
  deleteScrapeHistoryItems,
} from "~/features/scrape/services/read/history-delete";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import {
  type ScrapeHistoryBulkDeleteResult,
  scrapeHistoryBulkDeleteInputSchema,
} from "~/features/scrape/types/history";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

const scrapeIdSchema = z.string().min(1).max(64);

function artifacts() {
  return createArtifactStore(resolveArtifactStoreConfig(getServerEnv()));
}

/** Deletes one owner-scoped scrape and drains its artifact outbox best-effort. */
export const deleteScrapeItem = createServerFn({ method: "POST" })
  .validator((id: unknown) => scrapeIdSchema.parse(id))
  .handler(async ({ data: id }) => {
    const user = await requireRequestUser();
    return deleteScrapeHistoryEntry(getDb(), artifacts(), user.id, id);
  });

/** Bulk deletion; foreign or missing ids are skipped without disclosure. */
export const deleteScrapeItems = createServerFn({ method: "POST" })
  .validator((raw: unknown) => scrapeHistoryBulkDeleteInputSchema.parse(raw))
  .handler(async ({ data }): Promise<ScrapeHistoryBulkDeleteResult> => {
    const user = await requireRequestUser();
    return deleteScrapeHistoryItems(getDb(), artifacts(), user.id, data);
  });
