export interface CrawlViewport {
  zoom: number;
  x: number;
  y: number;
}

export interface CrawlViewportInput {
  /** Layout bounds of the graph world. */
  width: number;
  height: number;
  /** Measured canvas size in CSS pixels. */
  viewportWidth: number;
  viewportHeight: number;
  /** Padding kept free around the fitted graph. */
  padding: number;
  minZoom: number;
  maxZoom: number;
}

/** One readable node at a time: below this, labels stop being legible. */
export const CRAWL_READABLE_ZOOM = 0.62;
/** Small graphs are never blown up past this, so they keep their real scale. */
const CRAWL_FIT_MAX_ZOOM = 1;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Centers content that fits; otherwise keeps the requested start inside the padded viewport. */
function placeAxis(start: number, size: number, viewport: number, zoom: number, padding: number) {
  const scaled = size * zoom;
  if (scaled <= viewport) return (viewport - scaled) / 2;
  return clamp(start, padding - scaled, viewport - padding);
}

/**
 * Explicit fit: the whole graph inside the viewport, centered, with padding,
 * bounded by the zoom limits. Used by the Fit control.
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
 * Initial viewport, chosen from the graph's size rather than a fixed percentage.
 * A graph that fits is shown whole. A graph that would shrink below a readable
 * node size opens at the readable zoom on its root instead, and the reader can
 * press Fit for the complete overview.
 */
export function initialCrawlViewport(
  input: CrawlViewportInput & { root: { x: number; y: number; w: number; h: number } | null },
): CrawlViewport | null {
  const fitted = fitCrawlViewport(input);
  if (!fitted) return null;
  const readableFloor = Math.min(input.maxZoom, Math.max(input.minZoom, CRAWL_READABLE_ZOOM));
  if (fitted.zoom >= readableFloor) return fitted;

  const { root, width, height, viewportWidth, viewportHeight, padding } = input;
  const zoom = readableFloor;
  const centerX = root ? root.x + root.w / 2 : width / 2;
  return {
    zoom,
    x: placeAxis(viewportWidth / 2 - centerX * zoom, width, viewportWidth, zoom, padding),
    y: placeAxis(padding, height, viewportHeight, zoom, padding),
  };
}
