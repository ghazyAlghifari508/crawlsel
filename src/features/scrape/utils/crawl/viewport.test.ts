import { afterEach, describe, expect, it } from "vitest";
import {
  CRAWL_DEFAULT_ZOOM,
  CRAWL_INITIAL_ROOT_Y_RATIO,
  fitCrawlViewport,
  initialCrawlViewport,
  readSavedCrawlViewport,
  shiftViewportForResize,
  writeSavedCrawlViewport,
} from "./viewport";

const base = {
  padding: 32,
  minZoom: 0.15,
  maxZoom: 1.8,
  viewportWidth: 1200,
  viewportHeight: 560,
};

afterEach(() => {
  if (typeof window !== "undefined") {
    window.sessionStorage.clear();
  }
});

describe("fitCrawlViewport", () => {
  it("centers a graph that fits and never exceeds the natural scale", () => {
    const viewport = fitCrawlViewport({ ...base, width: 600, height: 300 });
    expect(viewport?.zoom).toBe(1);
    expect(viewport?.x).toBe((1200 - 600) / 2);
    expect(viewport?.y).toBe((560 - 300) / 2);
  });

  it("fits a graph wider than the canvas inside the padding", () => {
    const viewport = fitCrawlViewport({ ...base, width: 2400, height: 1200 });
    expect(viewport?.zoom).toBeCloseTo((560 - 64) / 1200, 5);
    expect(viewport?.y).toBeCloseTo(32, 5);
  });

  it("refuses to compute a viewport without a measurable canvas", () => {
    expect(fitCrawlViewport({ ...base, width: 0, height: 100 })).toBeNull();
    expect(fitCrawlViewport({ ...base, width: 100, height: 100, viewportWidth: 0 })).toBeNull();
  });
});

describe("initialCrawlViewport", () => {
  it("always starts at 100% zoom and places the root near the upper center", () => {
    const root = { x: 1008, y: 32, w: 220, h: 62 };
    const viewport = initialCrawlViewport({
      ...base,
      width: 2300,
      height: 280,
      root,
    });
    expect(viewport?.zoom).toBe(CRAWL_DEFAULT_ZOOM);
    expect(viewport?.zoom).toBe(1);
    // Root sits horizontally centered at 100% scale.
    expect(viewport?.x).toBeCloseTo(base.viewportWidth / 2 - (root.x + root.w / 2), 5);
    // Root vertical center lands around 22% of the canvas height.
    const rootCenterY = (viewport?.y ?? 0) + root.y + root.h / 2;
    expect(rootCenterY).toBeCloseTo(base.viewportHeight * CRAWL_INITIAL_ROOT_Y_RATIO, 5);
    expect((viewport?.y ?? 0) + root.y).toBeGreaterThanOrEqual(base.padding);
  });

  it("does not zoom out even for a 50-page-wide graph", () => {
    const root = { x: 5800, y: 32, w: 220, h: 62 };
    const viewport = initialCrawlViewport({
      ...base,
      width: 12800,
      height: 600,
      root,
    });
    expect(viewport?.zoom).toBe(1);
    const rootLeft = (viewport?.x ?? 0) + root.x;
    const rootRight = rootLeft + root.w;
    expect(rootLeft).toBeGreaterThanOrEqual(0);
    expect(rootRight).toBeLessThanOrEqual(base.viewportWidth);
  });

  it("falls back deterministically without fabricating a root node", () => {
    const fallbackFocus = { x: 32, y: 32, w: 220, h: 62 };
    const withFallback = initialCrawlViewport({
      ...base,
      width: 1200,
      height: 400,
      root: null,
      fallbackFocus,
    });
    expect(withFallback?.zoom).toBe(1);
    expect(withFallback?.x).toBeCloseTo(base.viewportWidth / 2 - (32 + 110), 5);

    const graphCenter = initialCrawlViewport({
      ...base,
      width: 1200,
      height: 400,
      root: null,
    });
    expect(graphCenter?.zoom).toBe(1);
    expect(graphCenter?.x).toBeCloseTo(0, 5);
  });

  it("keeps the root fully visible on short canvases and returns null when unmeasurable", () => {
    const root = { x: 0, y: 32, w: 220, h: 62 };
    const short = initialCrawlViewport({
      ...base,
      viewportHeight: 160,
      width: 284,
      height: 126,
      root,
    });
    expect(short?.zoom).toBe(1);
    expect((short?.y ?? 0) + root.y).toBeGreaterThanOrEqual(base.padding);
    expect(initialCrawlViewport({ ...base, width: 0, height: 100, root })).toBeNull();
    expect(
      initialCrawlViewport({ ...base, viewportHeight: 0, width: 400, height: 200, root }),
    ).toBeNull();
  });
});

describe("shiftViewportForResize", () => {
  it("keeps the focal center stable across container resizes", () => {
    expect(
      shiftViewportForResize(
        { x: -500, y: 60 },
        { width: 1000, height: 500 },
        { width: 1200, height: 700 },
      ),
    ).toEqual({ x: -400, y: 160 });
  });
});

describe("saved crawl viewport persistence", () => {
  it("scopes saved viewports by scrape id and rejects malformed entries", () => {
    const originalWindow = globalThis.window;
    const store = new Map<string, string>();
    const fakeWindow = {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    };
    Object.defineProperty(globalThis, "window", { value: fakeWindow, configurable: true });
    try {
      writeSavedCrawlViewport("scrape-a", { zoom: 1.2, x: -120, y: 48 });
      expect(readSavedCrawlViewport("scrape-a", 0.15, 1.8)).toEqual({ zoom: 1.2, x: -120, y: 48 });
      expect(readSavedCrawlViewport("scrape-b", 0.15, 1.8)).toBeNull();
      store.set("crawlsel:sitemap-viewport:bad", "{not-json");
      expect(readSavedCrawlViewport("bad", 0.15, 1.8)).toBeNull();
      writeSavedCrawlViewport("scrape-c", { zoom: 9, x: 0, y: 0 });
      expect(readSavedCrawlViewport("scrape-c", 0.15, 1.8)?.zoom).toBe(1.8);
    } finally {
      Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true });
    }
  });
});
