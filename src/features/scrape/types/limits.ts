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
  imageDownloadConcurrency: 4,
  imageFetchTimeoutMs: 10_000,
  imageDataUrlMaxBytes: 2_000_000,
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
export const SCRAPE_MOBILE_VIEWPORT = { width: 390, height: 844 } as const;
export const SCRAPE_SCREENSHOT_FULL_PAGE_MAX_HEIGHT = 6_000;

export const SCRAPE_NAVIGATION_TIMEOUT_MS = 35_000;
export const SCRAPE_NETWORK_IDLE_TIMEOUT_MS = 6_000;
export const SCRAPE_POST_SCROLL_IDLE_TIMEOUT_MS = 2_500;
export const SCRAPE_SETTLE_MS = 300;

/**
 * Stylesheet reconstruction budgets, sized from measured captures
 * (notion.com: 60 stylesheets, 2.35 MB of CSS, largest 473 KB) and kept
 * inside the artifact limits below.
 */
export const SCRAPE_CSS_LIMITS = {
  stylesheets: 200,
  stylesheetBytes: 1_500_000,
  totalBytes: 5_000_000,
  importDepth: 5,
} as const;

/** Self-contained preview budgets; the artifact total is `preview_html`. */
export const SCRAPE_PREVIEW_LIMITS = {
  fontBytes: 1_000_000,
  imageBytes: 2_000_000,
  settleTimeoutMs: 4_000,
  /** Kept free for the injected CSP, scroll style and referrer meta. */
  reservedBytes: 100_000,
} as const;
export const SCRAPE_SOURCE_PREVIEW_MAX_LINES = 3_000;
export const SCRAPE_SOURCE_PREVIEW_MAX_CHARS = 250_000;
export const SCRAPE_SOURCE_PREVIEW_MAX_HEIGHT = 560;

/**
 * Client-side HTML source formatting and virtualized viewer bounds.
 * `js-beautify` scales linearly at ~1.37s/MB on real minified HTML, so auto-
 * formatting runs inside a Web Worker up to 3 MB with a 10s termination guard.
 * Above these bounds, the untouched original source remains scrollable.
 */
export const SCRAPE_HTML_FORMAT_MAX_BYTES = 3_000_000;
export const SCRAPE_HTML_FORMAT_TIMEOUT_MS = 10_000;
export const SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS = 4_000;
export const SCRAPE_HTML_VIRTUALIZE_LINE_THRESHOLD = 1_500;
export const SCRAPE_HTML_VIRTUALIZE_CHAR_THRESHOLD = 150_000;
export const SCRAPE_HTML_SOURCE_ROW_HEIGHT = 21;
/** Browser fixed-precision layout ceiling (matches CodeMirror `VP.MaxDOMHeight`). */
export const SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT = 7_000_000;

export const SCRAPE_ARTIFACT_LIMITS = {
  html: 10_000_000,
  preview_html: 10_000_000,
  screenshot: 20_000_000,
  image: 15_000_000,
  scrapeBytes: 100_000_000,
  ownerBytes: 500_000_000,
} as const;

export const SCRAPE_ARTIFACT_CAPABILITY_TTL_MS = 60 * 60 * 1000;

/** Crawl pacing and bounded page content extraction. */
export const CRAWL_REQUEST_GAP_MS = 1_000;
export const CRAWL_CONTENT_LIMITS = {
  urlChars: 4096,
  descriptionChars: 2_000,
  headingChars: 500,
  headings: 100,
  sectionTextChars: 8_000,
  sections: 50,
  totalSectionChars: 32_000,
  textChars: 12_000,
  links: 200,
  internalLinks: 100,
  externalLinks: 100,
  images: 50,
  blueprintDescriptionChars: 240,
  blueprintSectionSentenceMinChars: 240,
  blueprintDigitLadderMinTokens: 6,
  blueprintDigitCycleMinTokens: 20,
  blueprintListMaxItems: 50,
} as const;

/** Design synthesis output budget, derived from the response schema limits. */
export const DESIGN_SYNTHESIS_DETAIL_MAX_CHARS = 500;
export const DESIGN_SYNTHESIS_PAYLOAD_MAX_CHARS = 60_000;
export const DESIGN_SYNTHESIS_MAX_COLORS = 40;
export const DESIGN_SYNTHESIS_MAX_TYPOGRAPHY = 20;
export const DESIGN_SYNTHESIS_MAX_SPACING = 30;
export const DESIGN_SYNTHESIS_MAX_RADII = 20;
export const DESIGN_SYNTHESIS_MAX_BORDERS = 12;
export const DESIGN_SYNTHESIS_MAX_OBSERVED_COMPONENTS = 12;

/** AI transport bounds. The worker job signal still caps total execution. */
export const AI_STREAM_STALL_TIMEOUT_MS = 45_000;
export const AI_SYNTHESIS_TOTAL_TIMEOUT_MS = 120_000;
export const AI_SYNTHESIS_MAX_ATTEMPTS = 2;
export const AI_SYNTHESIS_RESPONSE_MAX_CHARS = 120_000;
/** Wait before retrying a transient provider failure, and its Retry-After cap. */
export const AI_RETRY_DELAY_MS = 2_000;
export const AI_RETRY_AFTER_MAX_MS = 10_000;

/** AI-only enrichment retry bounds (persisted in scrape metadata). */
export const DESIGN_ENRICHMENT_MAX_ATTEMPTS = 2;
export const DESIGN_ENRICHMENT_LEASE_MS = 3 * 60 * 1000;
export const DESIGN_AI_BUDGET_SAFETY_MS = 5_000;
