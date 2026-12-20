import { SCRAPE_MODES, type ScrapeMode } from "./status";

const SCRAPE_WORKSPACE_DEFAULT_MODE: ScrapeMode = "design";

export interface ScrapeWorkspaceSearch {
  mode?: ScrapeMode;
}

function isScrapeMode(value: unknown): value is ScrapeMode {
  return typeof value === "string" && (SCRAPE_MODES as readonly string[]).includes(value);
}

/**
 * Validates the workspace `mode` URL parameter. An unknown value is dropped
 * rather than coerced, so the default and remembered-mode rules apply.
 */
export function parseScrapeWorkspaceSearch(raw: unknown): ScrapeWorkspaceSearch {
  if (typeof raw !== "object" || raw === null) return {};
  const mode = Reflect.get(raw, "mode");
  return isScrapeMode(mode) ? { mode } : {};
}

export function resolveScrapeWorkspaceMode(search: ScrapeWorkspaceSearch): ScrapeMode {
  return search.mode ?? SCRAPE_WORKSPACE_DEFAULT_MODE;
}

const MODE_STORAGE_KEY = "crawlsel:scrape-mode";

/** Session-scoped mode memory; storage may be unavailable (SSR, privacy mode). */
export function getRememberedScrapeMode(storage?: Storage): ScrapeMode | null {
  const target = storage ?? (typeof window === "undefined" ? null : window.sessionStorage);
  if (!target) return null;
  try {
    const value = target.getItem(MODE_STORAGE_KEY);
    return isScrapeMode(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveRememberedScrapeMode(mode: ScrapeMode, storage?: Storage): void {
  const target = storage ?? (typeof window === "undefined" ? null : window.sessionStorage);
  if (!target) return;
  try {
    target.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Storage can be full or blocked; mode memory is an enhancement, not a requirement.
  }
}
