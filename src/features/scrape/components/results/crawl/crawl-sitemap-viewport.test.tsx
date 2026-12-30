// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { CrawlResultView } from "./crawl-result-view";
import { CrawlSitemapGraph } from "./crawl-sitemap-graph";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

function page(
  id: string,
  url: string,
  parentUrl: string | null = null,
  depth = 0,
  title: string | null = null,
): CrawlPageSummary {
  return {
    id,
    url,
    parentUrl,
    depth,
    status: "completed",
    title,
    httpStatus: 200,
    error: null,
    failureCode: null,
    outgoingPages: [],
    updatedAt: "2026-12-21T00:00:00.000Z",
  };
}

describe("CrawlSitemapGraph viewport lifecycle", () => {
  it("initializes wide graphs at 100%, preserves zoom across resize and scopes saved viewports", () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const originalRO = globalThis.ResizeObserver;
    let canvasWidth = 1000;
    let canvasHeight = 560;
    const instances: Array<{ cb: ResizeObserverCallback; instance: ResizeObserver }> = [];

    class MockResizeObserver implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        instances.push({ cb, instance: this });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList.contains("crawl-sitemap__canvas")) {
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: canvasWidth,
          bottom: canvasHeight,
          width: canvasWidth,
          height: canvasHeight,
          toJSON: () => ({}),
        };
      }
      return originalRect.call(this);
    };
    globalThis.ResizeObserver = MockResizeObserver;

    try {
      const widePages = [
        page("root", "https://example.test/", null, 0, "Home"),
        ...Array.from({ length: 9 }, (_, i) =>
          page(`c-${i}`, `https://example.test/c-${i}`, "https://example.test/", 1, `Child ${i}`),
        ),
      ];
      const { container, rerender } = render(
        <CrawlSitemapGraph
          scrapeId="scrape-wide"
          pages={widePages}
          selectedId="root"
          onSelect={() => undefined}
        />,
      );
      expect(screen.getByText("100%")).toBeDefined();
      const world = container.querySelector(".crawl-sitemap__world");
      const initialTransform = world?.getAttribute("style") ?? "";
      expect(initialTransform).toContain("scale(1)");

      // Hiding the canvas (display: none reports 0x0) must not reset zoom or pan.
      canvasWidth = 0;
      canvasHeight = 0;
      act(() => {
        for (const entry of instances) entry.cb([], entry.instance);
      });
      expect(world?.getAttribute("style")).toBe(initialTransform);

      // Resizing the canvas adjusts center without fitting or changing zoom.
      canvasWidth = 1200;
      canvasHeight = 640;
      act(() => {
        for (const entry of instances) entry.cb([], entry.instance);
      });
      expect(screen.getByText("100%")).toBeDefined();
      expect(world?.getAttribute("style")).toContain("scale(1)");
      expect(world?.getAttribute("style")).not.toBe(initialTransform);

      // Explicit Fit View zooms out for the wide graph, and Ctrl+F is not hijacked.
      const canvas = screen.getByRole("application", {
        name: copy.crawlResult.sitemap.canvasLabel,
      });
      const beforeCtrlF = screen.getByText(/%$/).textContent;
      fireEvent.keyDown(canvas, { key: "f", ctrlKey: true });
      expect(screen.getByText(/%$/).textContent).toBe(beforeCtrlF);
      fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.fit }));
      const fitLabel = screen.getByText(/%$/).textContent ?? "";
      expect(Number.parseInt(fitLabel, 10)).toBeLessThan(100);

      // Switching to a different extraction result starts cleanly at 100% without leaking state.
      rerender(
        <CrawlSitemapGraph
          scrapeId="scrape-other"
          pages={[page("other-root", "https://other.test/", null, 0, "Other Home")]}
          selectedId="other-root"
          onSelect={() => undefined}
        />,
      );
      expect(screen.getByText("100%")).toBeDefined();

      // Returning to the first extraction restores its saved Fit View zoom.
      rerender(
        <CrawlSitemapGraph
          scrapeId="scrape-wide"
          pages={widePages}
          selectedId="root"
          onSelect={() => undefined}
        />,
      );
      expect(screen.getByText(/%$/).textContent).toBe(fitLabel);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      globalThis.ResizeObserver = originalRO;
    }
  });

  it("suppresses only the trailing click after a pan drag and allows a 50-page fit", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const onSelect = vi.fn();
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList.contains("crawl-sitemap__canvas")) {
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 1216,
          bottom: 560,
          width: 1216,
          height: 560,
          toJSON: () => ({}),
        };
      }
      return originalRect.call(this);
    };
    try {
      const fiftyPages: CrawlPageSummary[] = [
        page("root", "https://example.test/", null, 0, "Home"),
        ...Array.from({ length: 49 }, (_, i) =>
          page(`p-${i}`, `https://example.test/p-${i}`, "https://example.test/", 1, `Page ${i}`),
        ),
      ];
      render(
        <CrawlSitemapGraph
          scrapeId="scrape-50"
          pages={fiftyPages}
          selectedId="root"
          onSelect={onSelect}
        />,
      );
      expect(screen.getByText("100%")).toBeDefined();
      const canvas = screen.getByRole("application", {
        name: copy.crawlResult.sitemap.canvasLabel,
      });
      const rootNode = screen.getByRole("button", { name: /Home, Completed/ });

      // Pan drag exceeding threshold suppresses the immediate trailing click.
      fireEvent.pointerDown(rootNode, { clientX: 100, clientY: 100, buttons: 1, pointerId: 1 });
      fireEvent.pointerMove(canvas, { clientX: 120, clientY: 100, buttons: 1, pointerId: 1 });
      fireEvent.pointerUp(canvas, { pointerId: 1 });
      fireEvent.click(rootNode);
      expect(onSelect).not.toHaveBeenCalled();

      // After the tick clears, a subsequent click (or keyboard Enter/Space) succeeds.
      fireEvent.pointerDown(rootNode, { clientX: 100, clientY: 100, buttons: 1, pointerId: 2 });
      fireEvent.pointerMove(canvas, { clientX: 120, clientY: 100, buttons: 1, pointerId: 2 });
      fireEvent.pointerUp(canvas, { pointerId: 2 });
      act(() => {
        vi.advanceTimersByTime(10);
      });
      fireEvent.click(rootNode);
      expect(onSelect).toHaveBeenCalledWith("root");

      // Explicit Fit View fits a 50-page flat star below the former 15% floor (~9%).
      fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.fit }));
      const fitPct = Number.parseInt(screen.getByText(/%$/).textContent ?? "0", 10);
      expect(fitPct).toBeGreaterThanOrEqual(8);
      expect(fitPct).toBeLessThan(15);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      vi.useRealTimers();
    }
  });

  it("preserves zoom and pan across Sitemap, Pages, and Blueprint tab switches", async () => {
    const pages: CrawlPageSummary[] = [
      page("root", "https://example.test/", null, 0, "Home"),
      page("about", "https://example.test/about", "https://example.test/", 1, "About"),
    ];
    const detail: ScrapeDetail = {
      id: "scrape-tabs",
      sourceUrl: "https://example.test/",
      domain: "example.test",
      title: null,
      mode: "crawl",
      status: "completed",
      metadata: { mode: "crawl", stage: "completed", progress: 100 },
      createdAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T00:00:05.000Z",
      artifacts: [],
      images: [],
      pages,
      crawlScope: { maxPages: 10, maxDepth: 2, followSubdomains: false, urlRegex: "" },
      document: null,
    };
    const { container } = render(
      <CrawlResultView detail={detail} deps={{ loadExportPages: async () => [] }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.zoomIn }));
    const zoomedLabel = screen.getByText(/%$/).textContent;
    const world = container.querySelector(".crawl-sitemap__world");
    const zoomedStyle = world?.getAttribute("style");

    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.pages }));
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.blueprint }));
    await screen.findByText(copy.crawlResult.blueprint.note);
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.sitemap }));

    expect(screen.getByText(/%$/).textContent).toBe(zoomedLabel);
    expect(world?.getAttribute("style")).toBe(zoomedStyle);
  });
});
