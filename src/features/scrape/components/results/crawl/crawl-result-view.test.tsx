// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { CrawlPageContent } from "~/db/schema";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { CrawlPageDetail, CrawlPageSummary } from "~/features/scrape/types/crawl";
import { CrawlResultView, countCrawlPages, resolveCrawlRootId } from "./crawl-result-view";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function pageSummary(
  id: string,
  url: string,
  title: string,
  overrides: Partial<CrawlPageSummary> = {},
): CrawlPageSummary {
  return {
    id,
    url,
    parentUrl: null,
    depth: 0,
    status: "completed",
    title,
    httpStatus: 200,
    error: null,
    failureCode: null,
    outgoingPages: [],
    updatedAt: "2026-12-21T00:00:05.000Z",
    ...overrides,
  };
}

function content(overrides: Partial<CrawlPageContent> = {}): CrawlPageContent {
  return {
    description: "Page description",
    headings: ["Heading"],
    headingLevels: [{ level: 1, text: "Heading" }],
    text: "Page body text",
    links: [],
    internalLinks: [],
    externalLinks: [],
    images: [],
    patterns: [],
    sections: [],
    outgoingPages: [],
    ...overrides,
  };
}

function pageDetail(
  summary: CrawlPageSummary,
  overrides: Partial<CrawlPageContent> = {},
): CrawlPageDetail {
  return { ...summary, content: content(overrides) };
}

function scrapeDetail(
  pages: CrawlPageSummary[],
  overrides: Partial<ScrapeDetail> = {},
): ScrapeDetail {
  return {
    id: "scrape-1",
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
    crawlScope: {
      maxPages: 10,
      maxDepth: 2,
      followSubdomains: false,
      urlRegex: "",
    },
    document: null,
    ...overrides,
  };
}

const tree = [
  pageSummary("root", "https://example.test/", "Home"),
  pageSummary("about", "https://example.test/about", "About", {
    parentUrl: "https://example.test/",
    depth: 1,
  }),
  pageSummary("pricing", "https://example.test/pricing", "Pricing", {
    parentUrl: "https://example.test/",
    depth: 1,
  }),
];

describe("crawl result helpers", () => {
  it("counts persisted statuses without inferring a total", () => {
    const counts = countCrawlPages([
      pageSummary("a", "https://example.test/", "Home"),
      pageSummary("b", "https://example.test/b", "B", { status: "failed", httpStatus: 500 }),
      pageSummary("c", "https://example.test/c", "C", { status: "skipped" }),
      pageSummary("d", "https://example.test/d", "D", { status: "queued", httpStatus: null }),
    ]);
    expect(counts).toEqual({ discovered: 4, completed: 1, failed: 1, skipped: 1, queued: 1 });
  });

  it("treats the depth-0 seed row as the root, not a deeper orphan", () => {
    const pages = [
      pageSummary("orphan", "https://example.test/orphan", "Orphan", { depth: 2 }),
      pageSummary("root", "https://example.test/", "Home"),
    ];
    expect(resolveCrawlRootId(pages)).toBe("root");
    expect(
      resolveCrawlRootId([pageSummary("orphan", "https://example.test/x", "X", { depth: 1 })]),
    ).toBe("orphan");
    expect(resolveCrawlRootId([])).toBeNull();
  });
});

describe("CrawlResultView information architecture", () => {
  it("shows a compact real summary and opens on the Sitemap tab", () => {
    render(
      <CrawlResultView
        detail={scrapeDetail(tree)}
        deps={{ loadPage: async () => pageDetail(tree[0] as CrawlPageSummary) }}
      />,
    );
    const summary = screen.getByLabelText(copy.crawlResult.summaryLabel);
    expect(summary.textContent).toContain("3");
    expect(summary.textContent).toContain(copy.crawlResult.discovered);
    expect(summary.textContent).toContain(copy.crawlResult.crawled);
    expect(screen.queryByText(/Crawl limited to/i)).toBeNull();
    const tabs = screen.getByRole("tablist", { name: copy.crawlResult.tabs.label });
    const sitemapTab = within(tabs).getByRole("tab", { name: copy.crawlResult.tabs.sitemap });
    expect(sitemapTab.getAttribute("aria-selected")).toBe("true");
    expect(within(tabs).getByRole("tab", { name: copy.crawlResult.tabs.pages })).toBeDefined();
    expect(within(tabs).getByRole("tab", { name: copy.crawlResult.tabs.blueprint })).toBeDefined();
    // The graph is mounted, the inventory is not: no all-in-one layout.
    expect(
      screen.getByRole("application", { name: copy.crawlResult.sitemap.canvasLabel }),
    ).toBeDefined();
    expect(
      screen.queryByRole("searchbox", { name: copy.crawlResult.pages.searchLabel }),
    ).toBeNull();
  });

  it("switches views with the keyboard without mounting the other panels", () => {
    render(
      <CrawlResultView
        detail={scrapeDetail(tree)}
        deps={{ loadPage: async () => pageDetail(tree[0] as CrawlPageSummary) }}
      />,
    );
    const sitemapTab = screen.getByRole("tab", { name: copy.crawlResult.tabs.sitemap });
    fireEvent.keyDown(sitemapTab, { key: "ArrowRight" });
    const pagesTab = screen.getByRole("tab", { name: copy.crawlResult.tabs.pages });
    expect(pagesTab.getAttribute("aria-selected")).toBe("true");
    const panel = document.getElementById(pagesTab.getAttribute("aria-controls") ?? "");
    expect(panel).not.toBeNull();
    if (panel) {
      expect(
        within(panel).getByRole("searchbox", { name: copy.crawlResult.pages.searchLabel }),
      ).toBeDefined();
      expect(
        within(panel).getByRole("button", { name: copy.crawlResult.pages.detailsFor("Pricing") }),
      ).toBeDefined();
    }
    expect(screen.queryByRole("application")).toBeNull();
  });

  it("renders honest partial and all-failed notices from real counters", () => {
    const partial = [
      pageSummary("a", "https://example.test/", "Home"),
      pageSummary("b", "https://example.test/b", "B", { status: "failed", httpStatus: 500 }),
    ];
    const { rerender } = render(
      <CrawlResultView
        detail={scrapeDetail(partial)}
        deps={{ loadPage: async () => pageDetail(partial[0] as CrawlPageSummary) }}
      />,
    );
    expect(screen.getByText(copy.crawlResult.partialNotice(1, 0))).toBeDefined();
    const failedOnly = [
      pageSummary("a", "https://example.test/", "Home", { status: "failed", httpStatus: 500 }),
    ];
    rerender(
      <CrawlResultView
        detail={scrapeDetail(failedOnly, { status: "failed" })}
        deps={{ loadPage: async () => pageDetail(failedOnly[0] as CrawlPageSummary) }}
      />,
    );
    expect(screen.getByText(copy.crawlResult.allFailedNotice)).toBeDefined();
    rerender(<CrawlResultView detail={scrapeDetail([])} deps={{}} />);
    expect(screen.getByText(copy.crawlResult.emptyTitle)).toBeDefined();
    expect(screen.getByText(copy.crawlResult.emptyBody)).toBeDefined();
  });

  it("distinguishes reaching maxPages with remaining pages from normal bounded crawls", () => {
    const atLimitNoRemaining = Array.from({ length: 10 }, (_, i) =>
      pageSummary(`p-${i}`, `https://example.test/p-${i}`, `Page ${i}`, {
        parentUrl: i === 0 ? null : "https://example.test/p-0",
        depth: i === 0 ? 0 : 1,
      }),
    );
    const { rerender } = render(
      <CrawlResultView detail={scrapeDetail(atLimitNoRemaining)} deps={{}} />,
    );
    expect(screen.queryByText(copy.crawlResult.limitReachedNotice(10))).toBeNull();

    const atLimitWithRemaining = [
      pageSummary("p-0", "https://example.test/", "Home", {
        outgoingPages: ["https://example.test/unvisited-page"],
      }),
      ...atLimitNoRemaining.slice(1),
    ];
    rerender(<CrawlResultView detail={scrapeDetail(atLimitWithRemaining)} deps={{}} />);
    expect(screen.getByText(copy.crawlResult.limitReachedNotice(10))).toBeDefined();
  });
});

describe("CrawlResultView pages inventory", () => {
  it("searches by title, URL path and filters by crawl status", () => {
    const pages = [
      ...tree,
      pageSummary("failed", "https://example.test/docs/broken", "Docs", {
        parentUrl: "https://example.test/",
        depth: 1,
        status: "failed",
        httpStatus: 500,
      }),
    ];
    render(
      <CrawlResultView
        detail={scrapeDetail(pages)}
        deps={{ loadPage: async () => pageDetail(tree[0] as CrawlPageSummary) }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.pages }));
    const search = screen.getByRole("searchbox", { name: copy.crawlResult.pages.searchLabel });
    const detailsFor = (label: string) => copy.crawlResult.pages.detailsFor(label);
    fireEvent.change(search, { target: { value: "/docs/broken" } });
    expect(screen.queryByRole("button", { name: detailsFor("Home") })).toBeNull();
    expect(screen.getByRole("button", { name: detailsFor("Docs") })).toBeDefined();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(copy.crawlResult.pages.filterLabel), {
      target: { value: "failed" },
    });
    expect(screen.queryByRole("button", { name: detailsFor("Home") })).toBeNull();
    expect(screen.getByRole("button", { name: detailsFor("Docs") })).toBeDefined();

    fireEvent.change(screen.getByLabelText(copy.crawlResult.pages.filterLabel), {
      target: { value: "queued" },
    });
    expect(screen.getByText(copy.crawlResult.pages.noMatches)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.pages.clearFilters }));
    expect(screen.getByRole("button", { name: detailsFor("Home") })).toBeDefined();
  });

  it("labels the actual crawl seed row", () => {
    render(
      <CrawlResultView
        detail={scrapeDetail(tree)}
        deps={{ loadPage: async () => pageDetail(tree[0] as CrawlPageSummary) }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.pages }));
    expect(screen.getByText(`· ${copy.crawlResult.pages.rootLabel}`)).toBeDefined();
  });
});

describe("CrawlResultView shared page drawer", () => {
  it("opens from a sitemap node, loads that page once and closes on Escape", async () => {
    const loadPage = vi.fn(async (_scrapeId: string, pageId: string) =>
      pageDetail(pages.find((page) => page.id === pageId) as CrawlPageSummary),
    );
    const pages = tree;
    render(<CrawlResultView detail={scrapeDetail(pages)} deps={{ loadPage }} />);
    fireEvent.click(screen.getByRole("button", { name: /Pricing, Completed/ }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("heading", { name: "Pricing" })).toBeDefined();
    expect(await within(drawer).findByText("Page body text")).toBeDefined();
    expect(loadPage).toHaveBeenCalledWith("scrape-1", "pricing");

    // Reopening the same page reuses the cached detail instead of refetching.
    fireEvent.click(within(drawer).getByRole("button", { name: copy.crawlResult.detail.close }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pricing, Completed/ }));
    await screen.findByRole("dialog");
    expect(loadPage).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the same drawer from a Pages row and exposes the captured views", async () => {
    const page = pageSummary("about", "https://example.test/about", "About", {
      parentUrl: "https://example.test/",
      depth: 1,
    });
    const detail = pageDetail(page, {
      headings: ["Team", "History"],
      headingLevels: [
        { level: 1, text: "Team" },
        { level: 2, text: "History" },
      ],
      text: "About body",
      internalLinks: ["https://example.test/team"],
      externalLinks: ["https://external.test/press"],
      images: ["https://example.test/team.png"],
    });
    render(
      <CrawlResultView
        detail={scrapeDetail([tree[0] as CrawlPageSummary, page])}
        deps={{ loadPage: async () => detail }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.pages }));
    fireEvent.click(
      screen.getByRole("button", { name: copy.crawlResult.pages.detailsFor("About") }),
    );
    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText("About body")).toBeDefined();
    fireEvent.click(
      within(drawer).getByRole("tab", { name: copy.crawlResult.detail.views.headings }),
    );
    expect(within(drawer).getByText("Team")).toBeDefined();
    expect(within(drawer).getByText("H2")).toBeDefined();
    fireEvent.click(within(drawer).getByRole("tab", { name: copy.crawlResult.detail.views.links }));
    expect(within(drawer).getByText(copy.crawlResult.detail.internalLinks(1))).toBeDefined();
    expect(within(drawer).getByText(copy.crawlResult.detail.externalLinks(1))).toBeDefined();
    fireEvent.click(
      within(drawer).getByRole("tab", { name: copy.crawlResult.detail.views.images }),
    );
    expect(within(drawer).getByText(copy.crawlResult.detail.imagesNote)).toBeDefined();
    expect(
      within(drawer).getByRole("link", { name: "https://example.test/team.png" }),
    ).toBeDefined();
  });

  it("shows truthful state for a failed page without fetching content", async () => {
    const failed = pageSummary("failed", "https://example.test/broken", "Broken", {
      status: "failed",
      httpStatus: 500,
      error: "HTTP 500",
    });
    const loadPage = vi.fn(async () => pageDetail(failed));
    render(<CrawlResultView detail={scrapeDetail([failed])} deps={{ loadPage }} />);
    fireEvent.click(screen.getByRole("button", { name: /Broken, Failed/ }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("alert").textContent).toContain("HTTP 500");
    expect(loadPage).not.toHaveBeenCalled();
  });

  it("reports a failed page-detail load and retries it", async () => {
    const loadPage = vi
      .fn()
      .mockRejectedValueOnce(new Error("network failed"))
      .mockResolvedValueOnce(pageDetail(tree[0] as CrawlPageSummary));
    render(<CrawlResultView detail={scrapeDetail(tree)} deps={{ loadPage }} />);
    fireEvent.click(screen.getByRole("button", { name: /Home, Completed/ }));
    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText(copy.crawlResult.detail.loadPageFailed)).toBeDefined();
    fireEvent.click(
      within(drawer).getByRole("button", { name: copy.crawlResult.detail.retryLoad }),
    );
    expect(await within(drawer).findByText("Page body text")).toBeDefined();
    expect(loadPage).toHaveBeenCalledTimes(2);
  });
});

describe("CrawlResultView blueprint", () => {
  it("builds the stored blueprint once, then copies and downloads it", async () => {
    const fullRoot = pageDetail(tree[0] as CrawlPageSummary, { text: "Complete stored body text" });
    const loadExportPages = vi.fn(async () => [fullRoot]);
    const created: Blob[] = [];
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      if (blob instanceof Blob) created.push(blob);
      return "blob:mock-url";
    };
    URL.revokeObjectURL = () => undefined;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    try {
      render(
        <CrawlResultView
          detail={scrapeDetail([tree[0] as CrawlPageSummary])}
          deps={{ loadPage: async () => fullRoot, loadExportPages }}
        />,
      );
      expect(loadExportPages).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.blueprint }));
      expect(await screen.findByText(copy.crawlResult.blueprint.note)).toBeDefined();
      expect(loadExportPages).toHaveBeenCalledTimes(1);
      const labels = copy.crawlResult.blueprint;
      expect(screen.getByTestId("markdown-document-view")).toBeDefined();
      fireEvent.click(screen.getByRole("tab", { name: labels.sourceMode }));
      expect(screen.getByTestId("markdown-source-view").textContent).toContain(
        "# Website Blueprint",
      );
      fireEvent.click(screen.getByRole("tab", { name: labels.renderedMode }));
      expect(screen.getByTestId("markdown-document-view")).toBeDefined();

      fireEvent.click(screen.getByRole("button", { name: labels.copy }));
      await waitFor(() =>
        expect(writeText).toHaveBeenCalledWith(expect.stringContaining("# Website Blueprint")),
      );
      const markdown = writeText.mock.calls[0]?.[0] ?? "";
      expect(markdown).toContain("Complete stored body text");

      fireEvent.click(screen.getByRole("button", { name: labels.download }));
      expect(clickSpy).toHaveBeenCalled();
      const blob = created[0];
      expect(blob).toBeDefined();
      expect(await (blob as Blob).text()).toBe(markdown);
      expect(await screen.findByText(labels.downloadStarted)).toBeDefined();
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it("reports a blueprint load failure honestly and keeps the sitemap usable", async () => {
    render(
      <CrawlResultView
        detail={scrapeDetail(tree)}
        deps={{
          loadPage: async () => pageDetail(tree[0] as CrawlPageSummary),
          loadExportPages: async () => {
            throw new Error("network failed");
          },
        }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.blueprint }));
    expect(await screen.findByText(copy.crawlResult.blueprint.loadFailed)).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.sitemap }));
    expect(
      screen.getByRole("application", { name: copy.crawlResult.sitemap.canvasLabel }),
    ).toBeDefined();
  });

  it("explains that no blueprint can exist when no page completed", () => {
    const failed = [
      pageSummary("a", "https://example.test/", "Home", { status: "failed", httpStatus: 500 }),
    ];
    render(
      <CrawlResultView
        detail={scrapeDetail(failed, { status: "failed" })}
        deps={{ loadPage: async () => pageDetail(failed[0] as CrawlPageSummary) }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: copy.crawlResult.tabs.blueprint }));
    expect(screen.getByText(copy.crawlResult.blueprint.emptyTitle)).toBeDefined();
    expect(screen.getByText(copy.crawlResult.blueprint.emptyBody)).toBeDefined();
  });
});
