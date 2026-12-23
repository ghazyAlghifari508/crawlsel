import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { SCRAPE_MODES, type ScrapeMode } from "./status";

const SCRAPE_WORKSPACE_DEFAULT_MODE: ScrapeMode = "design";

export const SCRAPE_WORKSPACE_VIEWPORTS = ["desktop", "mobile", "both"] as const;
export const SCRAPE_WORKSPACE_THEMES = ["auto", "light", "dark", "both"] as const;

export type ScrapeWorkspaceViewport = (typeof SCRAPE_WORKSPACE_VIEWPORTS)[number];
export type ScrapeWorkspaceTheme = (typeof SCRAPE_WORKSPACE_THEMES)[number];

/**
 * Search state carried from the landing composer into the workspace. Every
 * value is optional: an absent parameter keeps the workspace defaults.
 */
export interface ScrapeWorkspaceSearch {
  mode?: ScrapeMode;
  url?: string;
  maxPages?: number;
  viewport?: ScrapeWorkspaceViewport;
  theme?: ScrapeWorkspaceTheme;
}

function isScrapeMode(value: unknown): value is ScrapeMode {
  return typeof value === "string" && (SCRAPE_MODES as readonly string[]).includes(value);
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === "string" && (options as readonly string[]).includes(value);
}

export function isScrapeWorkspaceViewport(value: unknown): value is ScrapeWorkspaceViewport {
  return isOneOf(value, SCRAPE_WORKSPACE_VIEWPORTS);
}

export function isScrapeWorkspaceTheme(value: unknown): value is ScrapeWorkspaceTheme {
  return isOneOf(value, SCRAPE_WORKSPACE_THEMES);
}

function readUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= SCRAPE_LIMITS.urlChars ? trimmed : undefined;
}

function readMaxPages(value: unknown): number | undefined {
  const numeric =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isInteger(numeric) && numeric >= 1 && numeric <= SCRAPE_LIMITS.maxPages
    ? numeric
    : undefined;
}

/**
 * Validates the workspace URL parameters. Unknown values are dropped rather
 * than coerced, so the default and remembered-mode rules still apply.
 */
export function parseScrapeWorkspaceSearch(raw: unknown): ScrapeWorkspaceSearch {
  if (typeof raw !== "object" || raw === null) return {};
  const mode = Reflect.get(raw, "mode");
  const url = readUrl(Reflect.get(raw, "url"));
  const maxPages = readMaxPages(Reflect.get(raw, "maxPages"));
  const viewport = Reflect.get(raw, "viewport");
  const theme = Reflect.get(raw, "theme");
  return {
    ...(isScrapeMode(mode) ? { mode } : {}),
    ...(url ? { url } : {}),
    ...(maxPages ? { maxPages } : {}),
    ...(isScrapeWorkspaceViewport(viewport) ? { viewport } : {}),
    ...(isScrapeWorkspaceTheme(theme) ? { theme } : {}),
  };
}

export function toScrapeWorkspaceSearchParams(
  search: ScrapeWorkspaceSearch,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (search.mode) params.mode = search.mode;
  if (search.url) params.url = search.url;
  if (search.maxPages) params.maxPages = String(search.maxPages);
  if (search.viewport) params.viewport = search.viewport;
  if (search.theme) params.theme = search.theme;
  return params;
}

/** Canonical workspace path used for links and post-auth redirects. */
export function scrapeWorkspacePath(search: ScrapeWorkspaceSearch): string {
  const params = new URLSearchParams(toScrapeWorkspaceSearchParams(search)).toString();
  return params ? `/scrape?${params}` : "/scrape";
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
