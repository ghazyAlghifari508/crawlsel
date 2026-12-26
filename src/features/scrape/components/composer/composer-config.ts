import type { ScrapeMode } from "~/features/scrape/types/status";

/** Hero tab order from the approved composer composition. */
export const COMPOSER_MODE_ORDER = [
  "html",
  "design",
  "images",
  "crawl",
] as const satisfies readonly ScrapeMode[];

export const COMPOSER_FIRST_MODE = COMPOSER_MODE_ORDER[0];

export const COMPOSER_TAB_LABELS: Record<ScrapeMode, string> = {
  html: "HTML",
  design: "DESIGN.md",
  images: "Images",
  crawl: "Crawl Website",
};

export const COMPOSER_ACTION_LABELS: Record<ScrapeMode, string> = {
  html: "Scrape HTML",
  design: "Generate DESIGN.md",
  images: "Scrape images",
  crawl: "Start crawling",
};
