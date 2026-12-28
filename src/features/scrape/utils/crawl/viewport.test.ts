import { describe, expect, it } from "vitest";
import { CRAWL_READABLE_ZOOM, fitCrawlViewport, initialCrawlViewport } from "./viewport";

const base = {
  padding: 24,
  minZoom: 0.25,
  maxZoom: 2,
  viewportWidth: 1200,
  viewportHeight: 760,
};

describe("fitCrawlViewport", () => {
  it("centers a graph that fits and never exceeds the natural scale", () => {
    const viewport = fitCrawlViewport({ ...base, width: 600, height: 300 });
    expect(viewport?.zoom).toBe(1);
    expect(viewport?.x).toBe((1200 - 600) / 2);
    expect(viewport?.y).toBe((760 - 300) / 2);
  });

  it("fits a graph wider than the canvas inside the padding", () => {
    const viewport = fitCrawlViewport({ ...base, width: 2400, height: 1200 });
    expect(viewport?.zoom).toBeCloseTo((1200 - 48) / 2400, 5);
    expect(viewport?.x).toBeCloseTo(24, 5);
  });

  it("refuses to compute a viewport without a measurable canvas", () => {
    expect(fitCrawlViewport({ ...base, width: 0, height: 100 })).toBeNull();
    expect(fitCrawlViewport({ ...base, width: 100, height: 100, viewportWidth: 0 })).toBeNull();
  });
});

describe("initialCrawlViewport", () => {
  it("shows a small graph whole instead of forcing a fixed percentage", () => {
    const viewport = initialCrawlViewport({
      ...base,
      width: 400,
      height: 200,
      root: { x: 0, y: 0, w: 208, h: 58 },
    });
    expect(viewport?.zoom).toBe(1);
  });

  it("opens a large graph at a readable zoom on its root instead of shrinking to fit", () => {
    const root = { x: 900, y: 32, w: 208, h: 58 };
    const viewport = initialCrawlViewport({
      ...base,
      width: 4200,
      height: 2400,
      root,
    });
    expect(viewport?.zoom).toBe(CRAWL_READABLE_ZOOM);
    // Root sits horizontally centered and the top of the graph stays visible.
    expect(viewport?.x).toBeCloseTo(600 - (root.x + root.w / 2) * CRAWL_READABLE_ZOOM, 5);
    expect(viewport?.y).toBeCloseTo(24, 5);
  });

  it("keeps the root visible when a very wide graph cannot fit at the readable zoom", () => {
    const root = { x: 0, y: 0, w: 208, h: 58 };
    const viewport = initialCrawlViewport({
      ...base,
      width: 20000,
      height: 800,
      root,
    });
    expect(viewport?.zoom).toBe(CRAWL_READABLE_ZOOM);
    const rootLeft = (viewport?.x ?? 0) + root.x * CRAWL_READABLE_ZOOM;
    const rootRight = rootLeft + root.w * CRAWL_READABLE_ZOOM;
    expect(rootLeft).toBeGreaterThanOrEqual(0);
    expect(rootRight).toBeLessThanOrEqual(base.viewportWidth);
  });

  it("respects a configured zoom floor above the readable floor", () => {
    const viewport = initialCrawlViewport({
      ...base,
      minZoom: 0.8,
      width: 6000,
      height: 4000,
      root: null,
    });
    expect(viewport?.zoom).toBe(0.8);
  });
});
