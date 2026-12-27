import type { ScrapeMode } from "./status";

/**
 * Catalog of extraction modes for the workspace. Order is the verified
 * reference order; Generate DESIGN.md is the default. `available` reflects
 * registered production handlers only, so the UI can never promise a mode the
 * worker cannot run.
 */
export interface ScrapeModeInfo {
  mode: ScrapeMode;
  label: string;
  description: string;
  available: boolean;
}

export interface ScrapeModeRegistration {
  mode: ScrapeMode;
  available: boolean;
}

const MODE_CATALOG: ReadonlyArray<{ mode: ScrapeMode; label: string; description: string }> = [
  {
    mode: "crawl",
    label: "Crawl Website",
    description: "Map the pages and structure a website links to from one starting URL.",
  },
  {
    mode: "design",
    label: "Generate DESIGN.md",
    description: "Measure the design system behind a page into a reusable DESIGN.md guide.",
  },
  {
    mode: "html",
    label: "Scrape HTML",
    description: "Capture the rendered HTML of a page and inspect its source.",
  },
  {
    mode: "images",
    label: "Scrape Images",
    description: "Discover image assets, their sources and metadata on a page.",
  },
];

/** Pure availability rule shared by the server boundary and the workspace UI. */
export function isModeAvailable(
  mode: ScrapeMode,
  registrations: ReadonlyArray<ScrapeModeRegistration>,
): boolean {
  return registrations.some((entry) => entry.mode === mode && entry.available);
}

export function describeScrapeModes(
  registrations: ReadonlyArray<ScrapeModeRegistration>,
): ScrapeModeInfo[] {
  return MODE_CATALOG.map((entry) => ({
    ...entry,
    available: isModeAvailable(entry.mode, registrations),
  }));
}

export function scrapeModeLabel(mode: ScrapeMode): string {
  return MODE_CATALOG.find((entry) => entry.mode === mode)?.label ?? mode;
}

/** Concise table labels; filter controls may still use the full catalog label. */
const MODE_COMPACT_LABELS: Record<ScrapeMode, string> = {
  crawl: "Crawl",
  design: "DESIGN.md",
  html: "HTML",
  images: "Images",
};

export function scrapeModeCompactLabel(mode: ScrapeMode): string {
  return MODE_COMPACT_LABELS[mode];
}
