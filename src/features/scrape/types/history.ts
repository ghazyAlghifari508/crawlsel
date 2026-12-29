import { z } from "zod";
import { SCRAPE_MODES, type ScrapeMode } from "./status";

export const SCRAPE_HISTORY_PAGE_SIZES = [10, 20, 50] as const;
const SCRAPE_HISTORY_DEFAULT_PAGE_SIZE = 10;
export const SCRAPE_HISTORY_MAX_LIMIT = 50;
export const SCRAPE_HISTORY_SEARCH_MAX_CHARS = 128;
export const SCRAPE_HISTORY_SEARCH_DEBOUNCE_MS = 300;
// A bulk selection is a server-computed snapshot of the ids matching the
// current filter, so a scrape created after the snapshot can never join a
// confirmed deletion. Both the snapshot and the delete request are bounded so
// one request cannot carry an unbounded payload; truncation is reported to the
// user instead of silently shrinking the deletion target.
export const SCRAPE_HISTORY_BULK_SELECTION_MAX_IDS = 1000;
export const SCRAPE_HISTORY_BULK_DELETE_MAX_IDS = 1000;
const SCRAPE_HISTORY_ID_MAX_CHARS = 64;

export const SCRAPE_HISTORY_STATUS_GROUPS = ["processing", "completed", "failed"] as const;
export type ScrapeHistoryStatusGroup = (typeof SCRAPE_HISTORY_STATUS_GROUPS)[number];

export const SCRAPE_HISTORY_SORTS = ["newest", "oldest"] as const;
type ScrapeHistorySort = (typeof SCRAPE_HISTORY_SORTS)[number];

export interface ScrapeHistorySearch {
  mode?: ScrapeMode;
  status?: ScrapeHistoryStatusGroup;
  q: string;
  sort: ScrapeHistorySort;
  page: number;
  pageSize: (typeof SCRAPE_HISTORY_PAGE_SIZES)[number];
}

const DEFAULT_SCRAPE_HISTORY_SEARCH: ScrapeHistorySearch = {
  q: "",
  sort: "newest",
  page: 1,
  pageSize: SCRAPE_HISTORY_DEFAULT_PAGE_SIZE,
};

function isMode(value: unknown): value is ScrapeMode {
  return typeof value === "string" && (SCRAPE_MODES as readonly string[]).includes(value);
}

function isStatusGroup(value: unknown): value is ScrapeHistoryStatusGroup {
  return (
    typeof value === "string" && (SCRAPE_HISTORY_STATUS_GROUPS as readonly string[]).includes(value)
  );
}

function isPageSize(value: number): value is ScrapeHistorySearch["pageSize"] {
  return (SCRAPE_HISTORY_PAGE_SIZES as readonly number[]).includes(value);
}

/**
 * Validates untrusted history search state (URL params or server input) into
 * the canonical shape. Unknown or malformed values fall back to defaults rather
 * than failing the route, and text is bounded before it reaches the database.
 */
export function parseScrapeHistorySearch(raw: unknown): ScrapeHistorySearch {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_SCRAPE_HISTORY_SEARCH };
  }
  const qValue = Reflect.get(raw, "q");
  const q =
    typeof qValue === "string" ? qValue.trim().slice(0, SCRAPE_HISTORY_SEARCH_MAX_CHARS) : "";
  const pageValue = Reflect.get(raw, "page");
  const page =
    typeof pageValue === "number" && Number.isSafeInteger(pageValue) && pageValue >= 1
      ? pageValue
      : 1;
  const pageSizeValue = Reflect.get(raw, "pageSize");
  const pageSizeRaw = typeof pageSizeValue === "number" ? pageSizeValue : Number.NaN;
  const pageSize = isPageSize(pageSizeRaw) ? pageSizeRaw : SCRAPE_HISTORY_DEFAULT_PAGE_SIZE;
  const sort = Reflect.get(raw, "sort") === "oldest" ? ("oldest" as const) : ("newest" as const);
  return {
    ...(isMode(Reflect.get(raw, "mode")) ? { mode: Reflect.get(raw, "mode") } : {}),
    ...(isStatusGroup(Reflect.get(raw, "status")) ? { status: Reflect.get(raw, "status") } : {}),
    q,
    sort,
    page,
    pageSize,
  };
}

/** Drops defaults so URLs stay short while remaining losslessly parseable. */
export function toScrapeHistorySearchParams(search: ScrapeHistorySearch): Record<string, string> {
  const params: Record<string, string> = {};
  if (search.mode) params.mode = search.mode;
  if (search.status) params.status = search.status;
  if (search.q) params.q = search.q;
  if (search.sort !== "newest") params.sort = search.sort;
  if (search.page !== 1) params.page = String(search.page);
  if (search.pageSize !== SCRAPE_HISTORY_DEFAULT_PAGE_SIZE) {
    params.pageSize = String(search.pageSize);
  }
  return params;
}

export interface ScrapeHistoryBulkDeleteResult {
  deleted: number;
  skipped: number;
  deletedIds: string[];
}

export interface ScrapeHistoryBulkSelection {
  ids: string[];
  total: number;
  truncated: boolean;
}

/** Confirmation dialog request shared by History and the sidebar recent list. */
export type DeleteRequest =
  { kind: "single"; id: string; label?: string } | { kind: "bulk"; count: number; ids: string[] };

export const scrapeHistoryBulkDeleteInputSchema = z.strictObject({
  ids: z.array(z.string().min(1).max(SCRAPE_HISTORY_ID_MAX_CHARS)).min(1),
});

export function resolveHistoryStatusGroup(status: string): ScrapeHistoryStatusGroup {
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  return "processing";
}

export function historyTotalPages(total: number, pageSize: number): number {
  if (!Number.isSafeInteger(total) || total <= 0) return 0;
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) return 0;
  return Math.ceil(total / pageSize);
}

export function historyPageRange(
  page: number,
  pageSize: number,
  total: number,
): { start: number; end: number } {
  if (!Number.isSafeInteger(total) || total <= 0) return { start: 0, end: 0 };
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : 1;
  const safeSize = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 10;
  const start = (safePage - 1) * safeSize + 1;
  if (start > total) return { start: total, end: total };
  return { start, end: Math.min(safePage * safeSize, total) };
}

export function isHistoryFiltered(search: { mode?: string; status?: string; q?: string }): boolean {
  return Boolean(search.mode ?? search.status ?? (search.q && search.q.length > 0));
}

/** The filter that decides which rows a "select all matching" scope covers. */
export function historyFilterKey(search: { mode?: string; status?: string; q?: string }): string {
  return `${search.mode ?? ""}|${search.status ?? ""}|${search.q ?? ""}`;
}

export function resolvePageAfterDelete(total: number, page: number, pageSize: number): number {
  const remaining = Number.isSafeInteger(total) ? Math.max(0, total - 1) : 0;
  const totalPages = historyTotalPages(remaining, pageSize);
  if (totalPages <= 0) return 1;
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : 1;
  return Math.min(safePage, totalPages);
}

/** A bulk delete can empty several pages at once, so resolve against rows actually removed. */
export function resolvePageAfterBulkDelete(
  total: number,
  deleted: number,
  page: number,
  pageSize: number,
): number {
  const safeTotal = Number.isSafeInteger(total) ? Math.max(0, total) : 0;
  const safeDeleted = Number.isSafeInteger(deleted) ? Math.max(0, deleted) : 0;
  const totalPages = historyTotalPages(safeTotal - safeDeleted, pageSize);
  if (totalPages <= 0) return 1;
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : 1;
  return Math.min(safePage, totalPages);
}
