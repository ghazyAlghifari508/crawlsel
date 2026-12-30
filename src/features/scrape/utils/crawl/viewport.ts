import { z } from "zod";

export interface CrawlViewport {
  zoom: number;
  x: number;
  y: number;
}

export interface CrawlViewportSize {
  width: number;
  height: number;
}

export interface CrawlViewportInput {
  /** Layout bounds of the graph world. */
  width: number;
  height: number;
  /** Measured canvas size in CSS pixels. */
  viewportWidth: number;
  viewportHeight: number;
  /** Padding kept free around the fitted graph or clamped focus node. */
  padding: number;
  minZoom: number;
  maxZoom: number;
}

export interface CrawlFocusRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Newly opened sitemaps always start at 100% scale so node labels stay readable. */
export const CRAWL_DEFAULT_ZOOM = 1;
/** Vertical center target for the homepage/root node inside the initial canvas (22%). */
export const CRAWL_INITIAL_ROOT_Y_RATIO = 0.22;
/** Small graphs are never blown up past 100% by explicit Fit View. */
const CRAWL_FIT_MAX_ZOOM = 1;
const VIEWPORT_STORAGE_PREFIX = "crawlsel:sitemap-viewport:";

const savedViewportSchema = z.object({
  zoom: z.number().finite().positive(),
  x: z.number().finite(),
  y: z.number().finite(),
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function viewportStorageKey(scrapeId: string): string {
  return `${VIEWPORT_STORAGE_PREFIX}${scrapeId}`;
}

/**
 * Explicit fit: the whole graph inside the viewport, centered, with padding,
 * bounded by the zoom limits. Used only when the user explicitly activates Fit View.
 */
export function fitCrawlViewport(input: CrawlViewportInput): CrawlViewport | null {
  const { width, height, viewportWidth, viewportHeight, padding, minZoom, maxZoom } = input;
  if (width <= 0 || height <= 0) return null;
  const availableWidth = viewportWidth - padding * 2;
  const availableHeight = viewportHeight - padding * 2;
  if (availableWidth <= 0 || availableHeight <= 0) return null;
  const zoom = clamp(
    Math.min(availableWidth / width, availableHeight / height, CRAWL_FIT_MAX_ZOOM),
    minZoom,
    maxZoom,
  );
  return {
    zoom,
    x: (viewportWidth - width * zoom) / 2,
    y: (viewportHeight - height * zoom) / 2,
  };
}

/**
 * Initial viewport for a newly opened sitemap: always uses 100% zoom (clamped
 * to configured limits) regardless of graph size or sibling count, centers the
 * actual crawl root horizontally, and places it in the upper portion (~22%) of
 * the measured canvas so the first level of discovered pages sits below it.
 * Falls back deterministically when the crawl has no identifiable root node.
 */
export function initialCrawlViewport(
  input: CrawlViewportInput & {
    root: CrawlFocusRect | null;
    fallbackFocus?: CrawlFocusRect | null;
  },
): CrawlViewport | null {
  const {
    width,
    height,
    viewportWidth,
    viewportHeight,
    padding,
    minZoom,
    maxZoom,
    root,
    fallbackFocus = null,
  } = input;
  if (width <= 0 || height <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return null;
  }
  const zoom = clamp(CRAWL_DEFAULT_ZOOM, minZoom, maxZoom);
  const focus = root ?? fallbackFocus ?? { x: width / 2, y: padding, w: 0, h: 0 };
  const centerX = focus.x + focus.w / 2;
  const scaledHeight = focus.h * zoom;
  const maxTop = Math.max(padding, viewportHeight - padding - scaledHeight);
  const targetTop = clamp(
    viewportHeight * CRAWL_INITIAL_ROOT_Y_RATIO - scaledHeight / 2,
    padding,
    maxTop,
  );
  return {
    zoom,
    x: viewportWidth / 2 - centerX * zoom,
    y: targetTop - focus.y * zoom,
  };
}

/**
 * Keeps the user's focal point centered when the canvas container resizes
 * (sidebar toggle, window resize, fullscreen toggle) without altering zoom.
 */
export function shiftViewportForResize(
  pan: { x: number; y: number },
  previousSize: CrawlViewportSize,
  nextSize: CrawlViewportSize,
): { x: number; y: number } {
  return {
    x: pan.x + (nextSize.width - previousSize.width) / 2,
    y: pan.y + (nextSize.height - previousSize.height) / 2,
  };
}

/** Reads a previously adjusted sitemap viewport scoped to one extraction result. */
export function readSavedCrawlViewport(
  scrapeId: string | undefined,
  minZoom: number,
  maxZoom: number,
): CrawlViewport | null {
  if (!scrapeId || typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(viewportStorageKey(scrapeId));
    if (!raw) return null;
    const parsed = savedViewportSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    return {
      zoom: clamp(parsed.data.zoom, minZoom, maxZoom),
      x: parsed.data.x,
      y: parsed.data.y,
    };
  } catch {
    return null;
  }
}

/** Persists the reader's sitemap viewport scoped to one extraction result. */
export function writeSavedCrawlViewport(
  scrapeId: string | undefined,
  viewport: CrawlViewport,
): void {
  if (!scrapeId || typeof window === "undefined") return;
  if (
    !Number.isFinite(viewport.zoom) ||
    !Number.isFinite(viewport.x) ||
    !Number.isFinite(viewport.y)
  ) {
    return;
  }
  try {
    window.sessionStorage.setItem(viewportStorageKey(scrapeId), JSON.stringify(viewport));
  } catch {
    // Ignore storage quota or restricted-context failures.
  }
}
