import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getDb } from "~/db/index.server";
import { requireRequestUser } from "~/features/auth/request.server";
import { readScrapeDetail, type ScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  listRecentScrapeHistory,
  loadScrapeHistoryPage,
  prepareScrapeHistorySelection,
  type ScrapeHistoryItem,
} from "~/features/scrape/services/read/history";
import {
  parseScrapeHistorySearch,
  type ScrapeHistoryBulkSelection,
  type ScrapeHistorySearch,
} from "~/features/scrape/types/history";
import { AuthenticationError, ExtractionError } from "~/lib/errors";

const scrapeIdSchema = z.string().min(1).max(64);

/**
 * Expected outcomes travel as values, not thrown errors: a server function
 * error is serialized across the wire and loses its class, so the browser could
 * not tell "not found" from "not signed in" from a real failure.
 */
export type ScrapeDetailLoad =
  { kind: "found"; detail: ScrapeDetail } | { kind: "not_found" } | { kind: "unauthenticated" };

export type ScrapeHistoryLoad =
  | {
      kind: "ready";
      items: ScrapeHistoryItem[];
      total: number;
      page: number;
      hasHistory: boolean;
      search: ScrapeHistorySearch;
    }
  | { kind: "unauthenticated" };

export type ScrapeHistorySelectionLoad =
  { kind: "ready"; selection: ScrapeHistoryBulkSelection } | { kind: "unauthenticated" };

function classify(error: unknown): "unauthenticated" | "not_found" | null {
  if (error instanceof AuthenticationError) return "unauthenticated";
  if (error instanceof ExtractionError && error.code === "INVALID_REQUEST") return "not_found";
  return null;
}

/** Owner-scoped detail load; the session id is the only owner input. */
export const loadScrapeDetail = createServerFn({ method: "GET" })
  .validator((id: unknown) => scrapeIdSchema.parse(id))
  .handler(async ({ data: id }): Promise<ScrapeDetailLoad> => {
    try {
      const user = await requireRequestUser();
      const detail = await readScrapeDetail(getDb(), { scrapeId: id, userId: user.id });
      return { kind: "found", detail };
    } catch (error) {
      switch (classify(error)) {
        case "unauthenticated":
          return { kind: "unauthenticated" };
        case "not_found":
          return { kind: "not_found" };
        default:
          throw error;
      }
    }
  });

export type RecentExtractionsLoad =
  { kind: "ready"; items: ScrapeHistoryItem[] } | { kind: "unauthenticated" };

/** Owner-scoped recent extractions for the authenticated application shell. */
export const loadRecentExtractions = createServerFn({ method: "GET" }).handler(
  async (): Promise<RecentExtractionsLoad> => {
    try {
      const user = await requireRequestUser();
      const items = await listRecentScrapeHistory(getDb(), user.id);
      return { kind: "ready", items };
    } catch (error) {
      if (classify(error) === "unauthenticated") return { kind: "unauthenticated" };
      throw error;
    }
  },
);

/** Owner-scoped history page with validated filters and clamped pagination. */
export const loadScrapeHistory = createServerFn({ method: "GET" })
  .validator((raw: unknown) => parseScrapeHistorySearch(raw))
  .handler(async ({ data: search }): Promise<ScrapeHistoryLoad> => {
    try {
      const user = await requireRequestUser();
      const result = await loadScrapeHistoryPage(getDb(), user.id, search);
      return {
        kind: "ready",
        items: result.items.items,
        total: result.items.total,
        page: result.page,
        hasHistory: result.hasHistory,
        search: { ...search, page: result.page },
      };
    } catch (error) {
      if (classify(error) === "unauthenticated") return { kind: "unauthenticated" };
      throw error;
    }
  });

/** Bounded id snapshot for "select all matching". */
export const prepareHistorySelection = createServerFn({ method: "GET" })
  .validator((raw: unknown) => parseScrapeHistorySearch(raw))
  .handler(async ({ data: search }): Promise<ScrapeHistorySelectionLoad> => {
    try {
      const user = await requireRequestUser();
      const selection = await prepareScrapeHistorySelection(getDb(), user.id, search);
      return { kind: "ready", selection };
    } catch (error) {
      if (classify(error) === "unauthenticated") return { kind: "unauthenticated" };
      throw error;
    }
  });
