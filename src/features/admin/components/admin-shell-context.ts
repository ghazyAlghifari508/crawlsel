/** Knowns Sidebar remembers the admin rail state separately from the workspace. */
export const ADMIN_SIDEBAR_STORAGE_KEY = "admin-sidebar";

/** Below this width the admin sidebar renders as an off-canvas sheet. */
export const ADMIN_SIDEBAR_MOBILE_BELOW = 1024;

/** Default server-side page size for administrative tables. */
export const ADMIN_PAGE_SIZE = 10;

/** Parses an optional `?page=` URL parameter, omitting page 1 so URLs stay clean. */
export function parseAdminPageParam(raw: unknown): number | undefined {
  const n = typeof raw === "string" || typeof raw === "number" ? Number(raw) : Number.NaN;
  return Number.isInteger(n) && n >= 2 ? n : undefined;
}
