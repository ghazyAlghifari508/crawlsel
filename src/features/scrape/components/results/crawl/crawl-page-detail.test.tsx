// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { CrawlHeading, CrawlSection } from "~/db/schema";
import type { CrawlPageDetail } from "~/features/scrape/types/crawl";
import { CrawlPageDetailView, getHeadingKey, getItemKey, getSectionKey } from "./crawl-page-detail";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function page(overrides: Partial<CrawlPageDetail> = {}): CrawlPageDetail {
  return {
    id: "page-1",
    url: "https://example.test/production",
    parentUrl: null,
    depth: 0,
    status: "completed",
    title: "Production Overview",
    httpStatus: 200,
    error: null,
    failureCode: null,
    outgoingPages: [],
    updatedAt: "2026-12-21T00:00:00.000Z",
    content: {
      description: "Production infrastructure overview",
      headings: ["Overview"],
      headingLevels: [{ level: 1, text: "Overview" }],
      sections: [{ title: "Overview", level: 1, text: "Body text" }],
      text: "Body text",
      links: [],
      internalLinks: [],
      externalLinks: [],
      images: [],
      patterns: ["nav"],
      outgoingPages: [],
    },
    ...overrides,
  };
}

describe("CrawlPageDetailView", () => {
  it("renders headings, sections, links, images and observed elements", () => {
    render(
      <CrawlPageDetailView
        page={page({
          content: {
            description: "Description",
            headings: ["Main heading"],
            headingLevels: [{ level: 1, text: "Main heading" }],
            sections: [{ title: "Section", level: 1, text: "Section body" }],
            text: "Body",
            links: ["https://example.test/a"],
            internalLinks: ["https://example.test/a"],
            externalLinks: ["https://external.test/b"],
            images: ["https://example.test/logo.png"],
            patterns: ["nav", "footer"],
            outgoingPages: ["https://example.test/a"],
          },
        })}
      />,
    );
    expect(screen.getByText("Main heading")).toBeDefined();
    expect(screen.getByText("Section")).toBeDefined();
    expect(screen.getByText("Section body")).toBeDefined();
    expect(screen.getByText(copy.crawlResult.internalLinks(1))).toBeDefined();
    expect(screen.getByText(copy.crawlResult.externalLinks(1))).toBeDefined();
    expect(screen.getByText(copy.crawlResult.imagesLabel(1))).toBeDefined();
    expect(screen.getByText(copy.crawlResult.viewImages)).toBeDefined();
    expect(screen.getByText(/nav, footer/)).toBeDefined();
    expect(screen.getByText(/Observed elements, not a claim/)).toBeDefined();
  });

  it("shows truthful notices for queued, skipped, and failed pages", () => {
    const { rerender } = render(
      <CrawlPageDetailView page={page({ status: "queued", httpStatus: null, content: null })} />,
    );
    expect(screen.getByText(copy.crawlResult.queuedNote)).toBeDefined();
    rerender(
      <CrawlPageDetailView
        page={page({
          status: "skipped",
          httpStatus: null,
          error: "Disallowed by robots.txt.",
          content: null,
        })}
      />,
    );
    expect(screen.getByText(/Disallowed by robots.txt/)).toBeDefined();
    rerender(
      <CrawlPageDetailView
        page={page({ status: "failed", httpStatus: 500, error: "HTTP 500", content: null })}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("HTTP 500");
  });

  it("shows empty notices when links or images were not recorded", () => {
    render(
      <CrawlPageDetailView
        page={page({
          content: {
            description: null,
            headings: [],
            headingLevels: [],
            sections: [],
            text: "",
            links: [],
            internalLinks: [],
            externalLinks: [],
            images: [],
            patterns: [],
            outgoingPages: [],
          },
        })}
      />,
    );
    expect(screen.getByText(copy.crawlResult.noHeadings)).toBeDefined();
    expect(screen.getAllByText(copy.crawlResult.noLinks).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(copy.crawlResult.noImages)).toBeDefined();
  });

  it("renders duplicate headings, sections, links, and images without key collisions", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const headings: CrawlHeading[] = [
      { level: 2, text: "Everything You Need" },
      { level: 2, text: "Everything You Need" },
    ];
    const sections: CrawlSection[] = [
      { title: "Shared Section", level: 2, text: "Section copy" },
      { title: "Shared Section", level: 2, text: "Section copy" },
    ];
    render(
      <CrawlPageDetailView
        page={page({
          content: {
            description: "Description",
            headings: ["Everything You Need", "Everything You Need"],
            headingLevels: headings,
            sections,
            text: "Body",
            links: ["https://example.test/docs", "https://example.test/docs"],
            internalLinks: ["https://example.test/docs", "https://example.test/docs"],
            externalLinks: [],
            images: ["https://example.test/a.png", "https://example.test/a.png"],
            patterns: [],
            outgoingPages: [],
          },
        })}
      />,
    );
    expect(screen.getAllByText("Everything You Need")).toHaveLength(2);
    expect(screen.getAllByText("Shared Section")).toHaveLength(2);
    const duplicateKeyWarning = consoleSpy.mock.calls.some((args) =>
      args.some(
        (arg) =>
          typeof arg === "string" && arg.includes("Encountered two children with the same key"),
      ),
    );
    expect(duplicateKeyWarning).toBe(false);
  });

  it("keeps stable keys for identical objects across reordered evaluations", () => {
    const first: CrawlHeading = { level: 2, text: "Alpha" };
    const second: CrawlHeading = { level: 2, text: "Beta" };
    const map1 = new Map<string, number>();
    expect(getHeadingKey(first, map1)).toBe("2-Alpha");
    expect(getHeadingKey(second, map1)).toBe("2-Beta");
    const map2 = new Map<string, number>();
    expect(getHeadingKey(second, map2)).toBe("2-Beta");
    expect(getHeadingKey(first, map2)).toBe("2-Alpha");

    const section: CrawlSection = { title: "Same", level: 2, text: "Copy" };
    expect(getSectionKey(section, new Map())).toBe("Same-Copy");
    const seen = new Map<string, number>();
    expect(getItemKey("https://example.test/a", seen)).toBe("https://example.test/a");
    expect(getItemKey("https://example.test/a", seen)).toBe("https://example.test/a-1");
  });
});
