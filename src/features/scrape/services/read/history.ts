import { and, asc, count, desc, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { scrapeArtifactDeletions, scrapeArtifacts, scrapes } from "~/db/schema";
import { reconcileDeletedScrapeCreditsInTx } from "~/features/billing/services/ledger";
import {
  historyTotalPages,
  isHistoryFiltered,
  SCRAPE_HISTORY_BULK_SELECTION_MAX_IDS,
  SCRAPE_HISTORY_MAX_LIMIT,
  SCRAPE_HISTORY_SEARCH_MAX_CHARS,
  type ScrapeHistoryBulkSelection,
  type ScrapeHistorySearch,
  type ScrapeHistoryStatusGroup,
} from "~/features/scrape/types/history";
import {
  ACTIVE_SCRAPE_STATUSES,
  type ScrapeMode,
  type ScrapeStatus,
} from "~/features/scrape/types/status";

export interface ScrapeHistoryItem {
  id: string;
  sourceUrl: string;
  domain: string;
  title: string | null;
  mode: ScrapeMode;
  status: ScrapeStatus;
  createdAt: string;
}

interface ScrapeHistoryPage {
  items: ScrapeHistoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface NormalizedScrapeHistoryQuery {
  mode?: ScrapeMode;
  status?: ScrapeHistoryStatusGroup;
  search: string;
  sort: "newest" | "oldest";
  limit: number;
  offset: number;
}

const PROCESSING_STATUSES = [...ACTIVE_SCRAPE_STATUSES];

export function normalizeScrapeHistoryQuery(
  raw: Partial<Pick<ScrapeHistorySearch, "mode" | "status" | "sort" | "pageSize" | "q">> & {
    search?: string;
    limit?: number;
    offset?: number;
  },
): NormalizedScrapeHistoryQuery {
  // The UI search state carries `q`; callers that already normalized text may
  // pass `search`. Both collapse to the same trimmed, bounded filter.
  const text = raw.q ?? raw.search ?? "";
  const search = text.trim().slice(0, SCRAPE_HISTORY_SEARCH_MAX_CHARS);
  const limit = Number.isSafeInteger(raw.limit)
    ? Math.min(Math.max(raw.limit as number, 1), SCRAPE_HISTORY_MAX_LIMIT)
    : (raw.pageSize ?? 10);
  const offset = Number.isSafeInteger(raw.offset) ? Math.max(raw.offset as number, 0) : 0;
  return {
    ...(raw.mode ? { mode: raw.mode } : {}),
    ...(raw.status ? { status: raw.status } : {}),
    search,
    sort: raw.sort === "oldest" ? "oldest" : "newest",
    limit: Math.min(limit, SCRAPE_HISTORY_MAX_LIMIT),
    offset,
  };
}

function escapeHistoryLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// A stable total order keeps pagination and the bulk selection snapshot
// pointing at the same rows even when several scrapes share a timestamp.
function historyOrdering(sort: "newest" | "oldest"): SQL[] {
  return sort === "oldest"
    ? [asc(scrapes.createdAt), asc(scrapes.id)]
    : [desc(scrapes.createdAt), desc(scrapes.id)];
}

function historyConditions(userId: string, query: NormalizedScrapeHistoryQuery): SQL[] {
  const conditions: SQL[] = [eq(scrapes.userId, userId), isNull(scrapes.deletedAt)];
  if (query.mode) conditions.push(eq(scrapes.mode, query.mode));
  if (query.status === "completed") conditions.push(eq(scrapes.status, "completed"));
  else if (query.status === "failed") conditions.push(eq(scrapes.status, "failed"));
  else if (query.status === "processing")
    conditions.push(inArray(scrapes.status, PROCESSING_STATUSES));
  if (query.search) {
    const pattern = `%${escapeHistoryLike(query.search)}%`;
    const searchCondition = or(
      ilike(scrapes.domain, pattern),
      ilike(scrapes.title, pattern),
      ilike(scrapes.sourceUrl, pattern),
    );
    if (searchCondition) conditions.push(searchCondition);
  }
  return conditions;
}

async function countScrapeHistory(
  db: Database,
  userId: string,
  raw: Parameters<typeof normalizeScrapeHistoryQuery>[0] = {},
): Promise<number> {
  const query = normalizeScrapeHistoryQuery(raw);
  const [row] = await db
    .select({ total: count() })
    .from(scrapes)
    .where(and(...historyConditions(userId, query)));
  return Number(row?.total ?? 0);
}

/** Owner-scoped history page with stable ordering; never reads deleted rows. */
async function listScrapeHistory(
  db: Database,
  userId: string,
  raw: Parameters<typeof normalizeScrapeHistoryQuery>[0] = {},
): Promise<ScrapeHistoryPage> {
  const query = normalizeScrapeHistoryQuery(raw);
  const [rows, total] = await Promise.all([
    db
      .select({
        id: scrapes.id,
        sourceUrl: scrapes.sourceUrl,
        domain: scrapes.domain,
        title: scrapes.title,
        mode: scrapes.mode,
        status: scrapes.status,
        createdAt: scrapes.createdAt,
      })
      .from(scrapes)
      .where(and(...historyConditions(userId, query)))
      .orderBy(...historyOrdering(query.sort))
      .limit(query.limit)
      .offset(query.offset),
    countScrapeHistory(db, userId, raw),
  ]);
  return {
    items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    total,
    limit: query.limit,
    offset: query.offset,
  };
}

const RECENT_EXTRACTIONS_LIMIT = 5;

/** Latest owner-scoped extractions for the application sidebar, newest first. */
export async function listRecentScrapeHistory(
  db: Database,
  userId: string,
  limit = RECENT_EXTRACTIONS_LIMIT,
): Promise<ScrapeHistoryItem[]> {
  const safeLimit = Number.isFinite(limit)
    ? Math.min(Math.max(Math.trunc(limit), 1), SCRAPE_HISTORY_MAX_LIMIT)
    : RECENT_EXTRACTIONS_LIMIT;
  const rows = await db
    .select({
      id: scrapes.id,
      sourceUrl: scrapes.sourceUrl,
      domain: scrapes.domain,
      title: scrapes.title,
      mode: scrapes.mode,
      status: scrapes.status,
      createdAt: scrapes.createdAt,
    })
    .from(scrapes)
    .where(and(eq(scrapes.userId, userId), isNull(scrapes.deletedAt)))
    .orderBy(...historyOrdering("newest"))
    .limit(safeLimit);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/** Bounded id snapshot for "select all matching": carries ids, never re-evaluates filters later. */
export async function prepareScrapeHistorySelection(
  db: Database,
  userId: string,
  raw: Parameters<typeof normalizeScrapeHistoryQuery>[0] = {},
): Promise<ScrapeHistoryBulkSelection> {
  const query = normalizeScrapeHistoryQuery({
    ...raw,
    limit: SCRAPE_HISTORY_BULK_SELECTION_MAX_IDS,
  });
  const rows = await db
    .select({ id: scrapes.id })
    .from(scrapes)
    .where(and(...historyConditions(userId, query)))
    .orderBy(...historyOrdering(query.sort))
    .limit(SCRAPE_HISTORY_BULK_SELECTION_MAX_IDS);
  const total = await countScrapeHistory(db, userId, raw);
  return {
    ids: rows.map((row) => row.id),
    total,
    truncated: total > rows.length,
  };
}

/**
 * Soft-deletes one owner-scoped scrape and queues each of its stored artifacts
 * for durable deletion in the same transaction. A missing or foreign row is a
 * no-op, so the caller cannot learn whether another tenant's id exists.
 */
export async function deleteScrapeHistoryItem(
  db: Database,
  userId: string,
  scrapeId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: scrapes.id, mode: scrapes.mode, status: scrapes.status })
      .from(scrapes)
      .where(and(eq(scrapes.id, scrapeId), eq(scrapes.userId, userId), isNull(scrapes.deletedAt)))
      .for("update")
      .limit(1);
    if (!row) return false;
    const artifacts = await tx
      .select({
        id: scrapeArtifacts.id,
        scrapeId: scrapeArtifacts.scrapeId,
        storageKey: scrapeArtifacts.storageKey,
      })
      .from(scrapeArtifacts)
      .where(
        and(
          eq(scrapeArtifacts.userId, userId),
          eq(scrapeArtifacts.scrapeId, scrapeId),
          inArray(scrapeArtifacts.status, ["pending", "active", "failed"]),
        ),
      )
      .for("update");
    for (const artifact of artifacts) {
      await tx
        .insert(scrapeArtifactDeletions)
        .values({
          artifactId: artifact.id,
          scrapeId: artifact.scrapeId,
          userId,
          storageKey: artifact.storageKey,
          reason: "scrape-delete",
        })
        .onConflictDoNothing({ target: scrapeArtifactDeletions.artifactId });
    }
    if (artifacts.length > 0) {
      await tx
        .update(scrapeArtifacts)
        .set({ status: "deleted", deletedAt: new Date() })
        .where(
          inArray(
            scrapeArtifacts.id,
            artifacts.map((artifact) => artifact.id),
          ),
        );
    }
    await tx
      .update(scrapes)
      .set({ deletedAt: new Date() })
      .where(and(eq(scrapes.id, scrapeId), eq(scrapes.userId, userId)));
    await reconcileDeletedScrapeCreditsInTx(tx, {
      scrapeId: row.id,
      userId,
      mode: row.mode,
      status: row.status,
    });
    return true;
  });
}

export interface ScrapeHistoryPageResult {
  items: ScrapeHistoryPage;
  page: number;
  /** True when the owner has at least one deletedAt-filtered history row. */
  hasHistory: boolean;
}

/** Loads one page, clamped to the pages that actually exist after filtering. */
export async function loadScrapeHistoryPage(
  db: Database,
  userId: string,
  search: ScrapeHistorySearch,
): Promise<ScrapeHistoryPageResult> {
  const offsetFor = (page: number) => (page - 1) * search.pageSize;
  const first = await listScrapeHistory(db, userId, {
    ...search,
    limit: search.pageSize,
    offset: offsetFor(search.page),
  });
  const totalPages = historyTotalPages(first.total, search.pageSize);
  const page = totalPages > 0 ? Math.min(Math.max(search.page, 1), totalPages) : 1;
  const items =
    page === search.page
      ? first
      : await listScrapeHistory(db, userId, {
          ...search,
          limit: search.pageSize,
          offset: offsetFor(page),
        });
  const hasHistory =
    items.total > 0
      ? true
      : isHistoryFiltered(search)
        ? (await countScrapeHistory(db, userId)) > 0
        : false;
  return { items, page, hasHistory };
}
