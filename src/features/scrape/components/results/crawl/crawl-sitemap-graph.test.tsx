// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { CrawlPageSummary } from "~/features/scrape/types/crawl";
import { CrawlSitemapGraph } from "./crawl-sitemap-graph";

afterEach(cleanup);

function page(
  id: string,
  url: string,
  parentUrl: string | null = null,
  depth = 0,
  title: string | null = null,
  status: CrawlPageSummary["status"] = "completed",
  outgoingPages: string[] = [],
): CrawlPageSummary {
  return {
    id,
    url,
    parentUrl,
    depth,
    status,
    title,
    httpStatus: status === "completed" ? 200 : status === "failed" ? 500 : null,
    error: null,
    failureCode: null,
    outgoingPages,
    updatedAt: "2026-12-21T00:00:00.000Z",
  };
}

function Harness({ pages, initial }: { pages: CrawlPageSummary[]; initial: string }) {
  const [selected, setSelected] = useState(initial);
  return <CrawlSitemapGraph pages={pages} selectedId={selected} onSelect={setSelected} />;
}

function edgePaths(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll("path[data-edge-kind]"));
}

const treePages = [
  page("p-root", "https://example.test/", null, 0, "Home"),
  page(
    "p-pricing",
    "https://example.test/pricing",
    "https://example.test/",
    1,
    "Pricing",
    "completed",
    ["https://example.test/docs"],
  ),
  page("p-docs", "https://example.test/docs", "https://example.test/", 1, "Docs"),
];

describe("CrawlSitemapGraph", () => {
  it("renders nothing when there are no pages", () => {
    const { container } = render(
      <CrawlSitemapGraph pages={[]} selectedId="" onSelect={() => undefined} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("draws only discovery edges until the reader reveals observed links", () => {
    const { container } = render(<Harness pages={treePages} initial="p-pricing" />);
    expect(edgePaths(container)).toHaveLength(2);
    expect(
      edgePaths(container).every((edge) => edge.getAttribute("data-edge-kind") === "primary"),
    ).toBe(true);
    const toggle = screen.getByRole("button", {
      name: copy.crawlResult.sitemap.otherLinks(1),
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(edgePaths(container)).toHaveLength(3);
    const observed = edgePaths(container).find(
      (edge) => edge.getAttribute("data-edge-kind") !== "primary",
    );
    expect(observed?.getAttribute("data-edge-from")).toBe("https://example.test/pricing");
    expect(observed?.getAttribute("data-edge-to")).toBe("https://example.test/docs");
    expect(observed?.getAttribute("stroke-dasharray")).toBe("5 4");
  });

  it("keeps observed links hidden again when another page is selected", () => {
    const { container } = render(<Harness pages={treePages} initial="p-pricing" />);
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.otherLinks(1) }));
    expect(edgePaths(container)).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Docs, Completed/ }));
    expect(edgePaths(container)).toHaveLength(2);
    // Docs has one observed incoming link from Pricing, so the toggle resets closed.
    expect(
      screen
        .getByRole("button", { name: copy.crawlResult.sitemap.otherLinks(1) })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("deduplicates cycles, self-links and duplicate relationships", () => {
    const pages = [
      page("a", "https://example.test/a", "https://example.test/b", 1, "A", "completed", [
        "https://example.test/b",
        "https://example.test/b",
        "https://example.test/a",
      ]),
      page("b", "https://example.test/b", "https://example.test/a", 1, "B", "completed", [
        "https://example.test/a",
      ]),
    ];
    const { container } = render(<Harness pages={pages} initial="a" />);
    const keys = edgePaths(container).map(
      (edge) => `${edge.getAttribute("data-edge-from")}->${edge.getAttribute("data-edge-to")}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("https://example.test/a->https://example.test/a");
    expect(screen.queryByRole("button", { name: /Page links/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Observed links/ })).toBeNull();
  });

  it("selects real page ids from nodes and describes root and status accessibly", () => {
    const onSelect = vi.fn();
    const longTitle = "A very long page title that is truncated in the node label";
    const pages = [page("root-id", "https://example.test/", null, 0, longTitle)];
    render(<CrawlSitemapGraph pages={pages} selectedId="root-id" onSelect={onSelect} />);
    const node = screen.getByRole("button", { name: /Completed, crawl starting page/ });
    expect(node.getAttribute("aria-pressed")).toBe("true");
    expect(node.getAttribute("title")).toContain(longTitle);
    expect(node.getAttribute("title")).toContain("https://example.test/");
    // Root treatment is a semantic class, and the path is the real normalized path.
    expect(node.closest(".crawl-sitemap-node")?.className).toContain("crawl-sitemap-node--root");
    expect(node.textContent).toContain("example.test");
    fireEvent.click(node);
    expect(onSelect).toHaveBeenCalledWith("root-id");
  });

  it("marks only the real seed as root and distinguishes failed, skipped and queued pages", () => {
    const pages = [
      page("root", "https://example.test/", null, 0, "Home"),
      page("failed", "https://example.test/failed", "https://example.test/", 1, "Failed", "failed"),
      page(
        "skipped",
        "https://example.test/skipped",
        "https://example.test/",
        1,
        "Skipped",
        "skipped",
      ),
      page("queued", "https://example.test/queued", "https://example.test/", 1, "Queued", "queued"),
    ];
    const { container } = render(<Harness pages={pages} initial="root" />);
    expect(screen.getByRole("button", { name: /Failed, Failed/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /Skipped, Skipped/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /Queued, Pending/ })).toBeDefined();
    expect(container.querySelectorAll(".crawl-sitemap-node--root")).toHaveLength(1);
    expect(container.querySelector(".crawl-sitemap-node--failed")).not.toBeNull();
    // Status never relies on colour alone: the accessible name carries it.
    expect(
      screen.getByRole("button", { name: /Failed, Failed/ }).getAttribute("aria-label"),
    ).toContain(copy.crawlResult.status.failed);
  });

  it("offers one zoom control set, fits explicitly, and preserves reader zoom across updates", () => {
    const { rerender } = render(
      <CrawlSitemapGraph pages={treePages} selectedId="p-root" onSelect={() => undefined} />,
    );
    expect(screen.getAllByRole("button", { name: copy.crawlResult.sitemap.zoomIn })).toHaveLength(
      1,
    );
    const before = screen.getByText(/%$/).textContent;
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.zoomIn }));
    const zoomed = screen.getByText(/%$/).textContent;
    expect(zoomed).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.zoomOut }));
    expect(screen.getByText(/%$/).textContent).toBe(before);

    const canvas = screen.getByRole("application", {
      name: copy.crawlResult.sitemap.canvasLabel,
    });
    const world = canvas.querySelector(".crawl-sitemap__world");
    const panBefore = world?.getAttribute("style") ?? "";
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(world?.getAttribute("style")).not.toBe(panBefore);
    fireEvent.keyDown(canvas, { key: "f" });

    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.zoomIn }));
    const userZoom = screen.getByText(/%$/).textContent;
    rerender(
      <CrawlSitemapGraph
        pages={[
          ...treePages,
          page("p-faq", "https://example.test/faq", "https://example.test/", 1, "FAQ"),
        ]}
        selectedId="p-root"
        onSelect={() => undefined}
      />,
    );
    expect(screen.getByText(/%$/).textContent).toBe(userZoom);
  });

  it("toggles the expanded canvas without leaving the workspace", () => {
    render(<CrawlSitemapGraph pages={treePages} selectedId="p-root" onSelect={() => undefined} />);
    const expand = screen.getByRole("button", { name: copy.crawlResult.sitemap.fullscreen });
    expect(expand.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(expand);
    const collapse = screen.getByRole("button", { name: copy.crawlResult.sitemap.exitFullscreen });
    expect(collapse.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(collapse);
    expect(screen.getByRole("button", { name: copy.crawlResult.sitemap.fullscreen })).toBeDefined();
  });

  it("keeps a dense bounded graph accessible and renders a viewport-independent canvas legend", () => {
    const children = Array.from({ length: 12 }, (_, index) =>
      page(
        `p-${index}`,
        `https://example.test/page-${index}`,
        "https://example.test/",
        1,
        `Page ${index}`,
      ),
    );
    const { container } = render(
      <CrawlSitemapGraph
        pages={[page("p-root", "https://example.test/", null, 0, "Home"), ...children]}
        selectedId="p-root"
        onSelect={() => undefined}
      />,
    );
    expect(screen.getAllByRole("button", { name: /, Completed/ })).toHaveLength(13);
    const legend = container.querySelector(".crawl-sitemap__legend");
    expect(legend).not.toBeNull();
    expect(legend?.closest(".crawl-sitemap__world")).toBeNull();
    expect(legend?.closest(".crawl-sitemap__viewport")).not.toBeNull();
    expect(legend?.textContent).toContain(copy.crawlResult.sitemap.discoveryLegend);
    expect(legend?.textContent).toContain(copy.crawlResult.sitemap.pageLinksLegend);
    expect(screen.queryByText(/Solid lines are discovery parents/i)).toBeNull();
  });

  it("initializes wide graphs at 100%, preserves zoom across resize and scopes saved viewports", () => {
    window.sessionStorage.clear();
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
      window.sessionStorage.clear();
    }
  });
});
