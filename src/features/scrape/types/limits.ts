export { FETCH_MAX_ASSET_BYTES as SCRAPE_MAX_ASSET_BYTES } from "~/lib/constants";

export const SCRAPE_LIMITS = {
  urlChars: 4096,
  maxPages: 50,
  maxDepth: 5,
  waitMs: 10_000,
  regexChars: 256,
  maxActiveJobs: 2,
  requestBytes: 16_000,
  imageCandidates: 200,
  imageMeasurementCount: 50,
  imageMeasurementTimeoutMs: 3_000,
  domScanElements: 5_000,
  maxFrames: 10,
  maxCrawlDelayMs: 60_000,
  captureMaxRequests: 500,
  captureMaxBytes: 50_000_000,
  jobTimeoutMs: 15 * 60 * 1000,
  queueHealthAfterMs: 30_000,
  designViews: 4,
} as const;

export const SCRAPE_DESKTOP_WIDTH = 1440;
export const SCRAPE_DESKTOP_HEIGHT = 900;
export const SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT = 6_000;

export const SCRAPE_NAVIGATION_TIMEOUT_MS = 35_000;
export const SCRAPE_NETWORK_IDLE_TIMEOUT_MS = 6_000;
export const SCRAPE_POST_SCROLL_IDLE_TIMEOUT_MS = 2_500;
export const SCRAPE_SETTLE_MS = 300;

export const SCRAPE_MAX_STYLESHEETS = 8;
export const SCRAPE_MAX_INLINE_CSS_BYTES = 512_000;
export const SCRAPE_SOURCE_PREVIEW_MAX_LINES = 3_000;
export const SCRAPE_SOURCE_PREVIEW_MAX_CHARS = 250_000;
export const SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT = 560;

export const SCRAPE_ARTIFACT_LIMITS = {
  html: 10_000_000,
  preview_html: 10_000_000,
  screenshot: 20_000_000,
  image: 15_000_000,
  scrapeBytes: 100_000_000,
  ownerBytes: 500_000_000,
} as const;

export const SCRAPE_ARTIFACT_CAPABILITY_TTL_MS = 60 * 60 * 1000;
