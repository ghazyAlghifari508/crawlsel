// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { CrawlPageContent } from "~/db/schema";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { CrawlPageDetail, CrawlPageSummary } from "~/features/scrape/types/crawl";
import { CrawlResultView, resolveSelectedPageId } from "./crawl-result-view";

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

describe("resolveSelectedPageId", () => {
  it("selects a real page when the current id is empty, stale, or removed", () => {
    const pages = [
      pageSummary("a", "https://example.test/", "First"),
      pageSummary("b", "https://example.test/b", "Second"),
    ];
    expect(resolveSelectedPageId(pages, "")).toBe("a");
    expect(resolveSelectedPageId(pages, "b")).toBe("b");
    expect(resolveSelectedPageId(pages, "removed")).toBe("a");
    expect(resolveSelectedPageId([], "stale")).toBe("");
  });
});

describe("CrawlResultView overview and inventory", () => {
  it("shows real counters, scope, limitations and source information", () => {
    const pages = [
      pageSummary("a", "https://example.test/", "Home"),
      pageSummary("b", "https://example.test/about", "About"),
      pageSummary("c", "https://example.test/failed", "Failed", {
        status: "failed",
        httpStatus: 500,
        error: "HTTP 500",
      }),
      pageSummary("d", "https://example.test/skipped", "Skipped", {
        status: "skipped",
        httpStatus: null,
      }),
    ];
    render(
      <CrawlResultView
        detail={scrapeDetail(pages)}
        deps={{ loadPage: async () => pageDetail(pages[0] as CrawlPageSummary) }}
      />,
    );
    const summary = screen.getByLabelText(copy.crawlResult.summaryLabel);
    expect(summary.textContent).toContain(copy.crawlResult.discovered);
    expect(summary.textContent).toContain("4");
    expect(summary.textContent).toContain(copy.crawlResult.completed);
    expect(summary.textContent).toContain("2");
    expect(summary.textContent).toContain(copy.crawlResult.failed);
    expect(summary.textContent).toContain("1");
    expect(summary.textContent).toContain(copy.crawlResult.skipped);
    expect(screen.getByText(copy.crawlResult.scopeLimit(10))).toBeDefined();
    expect(screen.getByText(copy.crawlResult.limitations)).toBeDefined();
    expect(screen.getByRole("link", { name: "https://example.test/" }).getAttribute("href")).toBe(
      "https://example.test/",
    );
    expect(screen.getByText(copy.crawlResult.partialNotice(1, 1))).toBeDefined();
  });

  it("shows honest all-failed and empty states", () => {
    const failed = pageSummary("a", "https://example.test/", "Home", {
      status: "failed",
      httpStatus: 404,
      error: "HTTP 404",
    });
    const { rerender } = render(
      <CrawlResultView
        detail={scrapeDetail([failed], { status: "failed" })}
        deps={{ loadPage: async () => pageDetail(failed) }}
      />,
    );
    expect(screen.getByText(copy.crawlResult.allFailedNotice)).toBeDefined();
    rerender(<CrawlResultView detail={scrapeDetail([])} deps={{}} />);
    expect(screen.getByText(copy.crawlResult.emptyTitle)).toBeDefined();
    expect(screen.getByText(copy.crawlResult.emptyBody)).toBeDefined();
  });

  it("filters the page inventory by search and status", () => {
    const pages = [
      pageSummary("a", "https://example.test/", "Home"),
      pageSummary("b", "https://example.test/pricing", "Pricing", {
        status: "failed",
        error: "HTTP 500",
      }),
    ];
    const loadPage = vi.fn(async (_scrapeId: string, pageId: string) =>
      pageDetail(pages.find((page) => page.id === pageId) as CrawlPageSummary),
    );
    render(<CrawlResultView detail={scrapeDetail(pages)} deps={{ loadPage }} />);
    const inventory = screen.getByRole("region", { name: copy.crawlResult.inventoryTitle });
    const search = within(inventory).getByRole("searchbox", { name: copy.crawlResult.searchLabel });
    fireEvent.change(search, { target: { value: "pricing" } });
    expect(within(inventory).queryByRole("button", { name: /Home/ })).toBeNull();
    expect(within(inventory).getByRole("button", { name: /Pricing/ })).toBeDefined();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.change(within(inventory).getByLabelText(copy.crawlResult.filterLabel), {
      target: { value: "failed" },
    });
    expect(within(inventory).queryByRole("button", { name: /Home/ })).toBeNull();
    expect(within(inventory).getByRole("button", { name: /Pricing/ })).toBeDefined();

    fireEvent.change(within(inventory).getByLabelText(copy.crawlResult.filterLabel), {
      target: { value: "queued" },
    });
    expect(within(inventory).getByText(copy.crawlResult.noMatches)).toBeDefined();
    fireEvent.click(within(inventory).getByRole("button", { name: copy.crawlResult.clearFilters }));
    expect(within(inventory).getByRole("button", { name: /Home/ })).toBeDefined();
    expect(within(inventory).getByRole("button", { name: /Pricing/ })).toBeDefined();
  });
});

describe("CrawlResultView lazy explorer and export", () => {
  it("loads only the selected page content on demand and keeps selection in sync", async () => {
    const first = pageSummary("a", "https://example.test/", "First");
    const second = pageSummary("b", "https://example.test/second", "Second", {
      depth: 1,
      parentUrl: "https://example.test/",
    });
    const loadPage = vi.fn(async (_scrapeId: string, pageId: string) =>
      pageDetail(pageId === "a" ? first : second, {
        text: pageId === "a" ? "First body text" : "Second body text",
      }),
    );
    render(<CrawlResultView detail={scrapeDetail([first, second])} deps={{ loadPage }} />);
    expect(await screen.findByText("First body text")).toBeDefined();
    expect(loadPage).toHaveBeenCalledTimes(1);
    expect(loadPage).toHaveBeenCalledWith("scrape-1", "a");

    const inventory = screen.getByRole("region", { name: copy.crawlResult.inventoryTitle });
    fireEvent.click(within(inventory).getByRole("button", { name: /Second/ }));
    expect(await screen.findByText("Second body text")).toBeDefined();
    expect(loadPage).toHaveBeenCalledWith("scrape-1", "b");
    const explorer = screen.getByRole("region", { name: copy.crawlResult.explorerTitle });
    expect(within(explorer).getByRole("heading", { name: "Second" })).toBeDefined();
    const sitemapNode = screen.getByRole("button", { name: /Second, Completed/ });
    expect(sitemapNode.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(within(inventory).getByRole("button", { name: /First/ }));
    expect(await screen.findByText("First body text")).toBeDefined();
    expect(loadPage).toHaveBeenCalledTimes(2);
  });

  it("moves focus to the Page Explorer from the sitemap selection", async () => {
    const first = pageSummary("a", "https://example.test/", "First");
    const loadPage = vi.fn(async () => pageDetail(first));
    render(<CrawlResultView detail={scrapeDetail([first])} deps={{ loadPage }} />);
    await screen.findByText("Page body text");
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.sitemap.viewDetails }));
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: copy.crawlResult.explorerTitle }),
    );
  });

  it("exports the complete persisted document only when requested", async () => {
    const first = pageSummary("a", "https://example.test/", "First");
    const fullFirst = pageDetail(first, { text: "Complete stored body text" });
    const loadExportPages = vi.fn(async () => [fullFirst]);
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
    try {
      render(
        <CrawlResultView
          detail={scrapeDetail([first])}
          deps={{ loadPage: async () => fullFirst, loadExportPages }}
        />,
      );
      expect(loadExportPages).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.download }));
      await waitFor(() => expect(created).toHaveLength(1));
      expect(loadExportPages).toHaveBeenCalledWith("scrape-1");
      expect(clickSpy).toHaveBeenCalled();
      const markdown = await (created[0] as Blob).text();
      expect(markdown).toContain("# Website Blueprint");
      expect(markdown).toContain("Complete stored body text");
      expect(markdown).toContain("- Discovered: 1");
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it("reports export failures honestly", async () => {
    const first = pageSummary("a", "https://example.test/", "First");
    render(
      <CrawlResultView
        detail={scrapeDetail([first])}
        deps={{
          loadPage: async () => pageDetail(first),
          loadExportPages: async () => {
            throw new Error("network failed");
          },
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: copy.crawlResult.download }));
    expect(await screen.findByText(copy.crawlResult.downloadFailed)).toBeDefined();
  });
});
