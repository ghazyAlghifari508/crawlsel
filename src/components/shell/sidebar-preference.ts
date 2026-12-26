const SIDEBAR_STORAGE_KEY = "crawlsel:sidebar-collapsed";

/** Client preference for the desktop sidebar; storage may be unavailable. */
export function readSidebarCollapsed(storage?: Storage): boolean {
  const target = storage ?? (typeof window === "undefined" ? null : window.localStorage);
  if (!target) return false;
  try {
    return target.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean, storage?: Storage): void {
  const target = storage ?? (typeof window === "undefined" ? null : window.localStorage);
  if (!target) return;
  try {
    target.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "true" : "false");
  } catch {
    // Blocked or full storage leaves the default expanded state usable.
  }
}
