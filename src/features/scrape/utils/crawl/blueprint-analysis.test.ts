import { describe, expect, it } from "vitest";
import type { CrawlPageContent } from "~/db/schema";
import type { CrawlStoredPage } from "~/features/scrape/types/crawl";
import {
  cleanDecorativeDigitRuns,
  dedupeHeadings,
  describePage,
  sectionSentences,
} from "./blueprint-content";
import { deriveCoverage } from "./blueprint-coverage";
import { deriveSharedNavigation } from "./blueprint-nav";
import { derivePagePatterns, deriveSharedElements } from "./blueprint-patterns";

function page(overrides: Partial<CrawlStoredPage> & { id: string; url: string }): CrawlStoredPage {
  return {
    parentUrl: null,
    depth: 0,
    status: "completed",
    title: null,
    httpStatus: 200,
    content: null,
    error: null,
    failureCode: null,
    ...overrides,
  };
}

function content(overrides: Partial<CrawlPageContent> = {}): CrawlPageContent {
  return {
    description: null,
    headings: [],
    text: "",
    links: [],
    images: [],
    patterns: [],
    ...overrides,
  };
}

describe("blueprint content cleanup", () => {
  it("drops a decorative ladder and cycling counters with exact counts", () => {
    expect(cleanDecorativeDigitRuns("Value 0 1 2 3 4 5 6 7 8 9 done").text).toBe("Value done");
    const cycled = Array.from({ length: 3 }, () => "0 1 2 3 4 5 6 7 8 9").join(" ");
    const result = cleanDecorativeDigitRuns(`Start ${cycled} end`);
    expect(result.text).toBe("Start end");
    expect(result.removedRuns).toBe(1);
  });

  it("keeps short ordered lists, multi-digit values, and digits in words", () => {
    for (const value of ["Step 1 2 3 4 done", "Price 25000 for 40 units in 2026 and v2"]) {
      expect(cleanDecorativeDigitRuns(value).text).toBe(value);
      expect(cleanDecorativeDigitRuns(value).removedRuns).toBe(0);
    }
  });

  it("dedupes only adjacent headings with matching level and text", () => {
    const result = dedupeHeadings([
      { level: 2, text: "Features" },
      { level: 2, text: "features " },
      { level: 3, text: "Features" },
      { level: 2, text: "Pricing" },
      { level: 2, text: "Pricing" },
    ]);
    expect(result.headings).toEqual([
      { level: 2, text: "Features" },
      { level: 3, text: "Features" },
      { level: 2, text: "Pricing" },
    ]);
    expect(result.removedDuplicates).toBe(2);
    expect(
      dedupeHeadings([
        { level: 2, text: "Pricing" },
        { level: 2, text: "Features" },
        { level: 2, text: "Pricing" },
      ]).removedDuplicates,
    ).toBe(0);
  });

  it("describes pages from meta description or observed first section only", () => {
    expect(describePage(content({ description: "Official page description." }))).toEqual({
      text: "Official page description.",
      source: "meta",
    });
    expect(
      describePage(
        content({
          sections: [{ title: "Features", level: 2, text: "First sentence. Second sentence." }],
        }),
      ),
    ).toEqual({ text: "Features. First sentence.", source: "content" });
    expect(describePage(content())).toBeNull();
    expect(
      describePage(
        content({
          sections: [
            {
              title: "Stats",
              level: 2,
              text: "0 1 2 3 4 5 6 7 8 9 active customers.",
            },
          ],
        }),
      )?.text,
    ).toBe("Stats. active customers.");
  });

  it("splits long sections into sentences without dropping text", () => {
    expect(sectionSentences("Short sentence.")).toEqual(["Short sentence."]);
    expect(sectionSentences("   ")).toEqual([]);
    const text = Array.from(
      { length: 8 },
      (_, index) => `Sentence number ${index} is long enough to pass the threshold.`,
    ).join(" ");
    const sentences = sectionSentences(text);
    expect(sentences).toHaveLength(8);
    expect(sentences.at(-1)).toContain("Sentence number 7");
  });
});

describe("blueprint navigation, patterns, and coverage", () => {
  it("groups links repeated on every other link-bearing page", () => {
    const links = ["https://example.test/", "https://example.test/b", "https://example.test/c"];
    const pages = links.map((url, index) =>
      page({
        id: `p${index}`,
        url,
        title: index === 0 ? "Home" : index === 1 ? "Blog" : "Docs",
        content: content({ outgoingPages: links }),
      }),
    );
    const result = deriveSharedNavigation(pages);
    expect(result.shared.map((target) => target.url)).toEqual(links);
    expect(result.shared[0]?.sources).toEqual(["https://example.test/b", "https://example.test/c"]);
    expect(result.pageSpecific).toEqual([]);
  });

  it("does not call a two-page link shared navigation", () => {
    const result = deriveSharedNavigation([
      page({
        id: "a",
        url: "https://example.test/",
        content: content({ outgoingPages: ["https://example.test/b"] }),
      }),
      page({
        id: "b",
        url: "https://example.test/b",
        content: content({ outgoingPages: ["https://example.test/"] }),
      }),
    ]);
    expect(result.shared).toEqual([]);
    expect(result.pageSpecific).toEqual([
      { from: "https://example.test/", to: "https://example.test/b" },
      { from: "https://example.test/b", to: "https://example.test/" },
    ]);
  });

  it("groups pages by heading skeleton only when two pages share it", () => {
    const pages = [
      page({
        id: "a",
        url: "https://example.test/a",
        content: content({
          headingLevels: [
            { level: 1, text: "A" },
            { level: 2, text: "Body" },
          ],
        }),
      }),
      page({
        id: "b",
        url: "https://example.test/b",
        content: content({
          headingLevels: [
            { level: 1, text: "B" },
            { level: 2, text: "Other" },
          ],
        }),
      }),
    ];
    const patterns = derivePagePatterns(pages);
    expect(patterns).toHaveLength(1);
    expect(patterns[0]).toEqual({
      signature: "h1 > h2",
      pages: ["https://example.test/a", "https://example.test/b"],
      identicalHeadingText: false,
    });
    expect(derivePagePatterns([pages[0] as CrawlStoredPage])).toEqual([]);
    const identical = pages.map((row) => ({
      ...row,
      content: content({
        headingLevels: [
          { level: 1, text: "Same" },
          { level: 2, text: "Body" },
        ],
      }),
    }));
    expect(derivePagePatterns(identical)[0]?.identicalHeadingText).toBe(true);
  });

  it("reports only shared HTML tags observed on multiple pages", () => {
    const pages = [
      page({
        id: "a",
        url: "https://example.test/a",
        content: content({ patterns: ["nav", "form"] }),
      }),
      page({
        id: "b",
        url: "https://example.test/b",
        content: content({ patterns: ["nav", "footer"] }),
      }),
    ];
    expect(deriveSharedElements(pages)).toEqual([
      { tag: "nav", pages: ["https://example.test/a", "https://example.test/b"] },
    ]);
  });

  it("derives coverage limits and depth facts from persisted rows", () => {
    expect(deriveCoverage([])).toEqual({
      discovered: 0,
      completed: 0,
      skipped: 0,
      failed: 0,
      queued: 0,
      minDepth: null,
      maxDepth: null,
      pageLimitReached: false,
      depthLimitReached: false,
      stoppedByPageLimit: false,
    });
    const pages = [
      page({ id: "a", url: "https://example.test/", depth: 0 }),
      page({ id: "b", url: "https://example.test/b", depth: 1 }),
      page({ id: "c", url: "https://example.test/c", depth: 1, status: "failed" }),
      page({ id: "d", url: "https://example.test/d", depth: 1, status: "skipped" }),
    ];
    expect(deriveCoverage(pages, { maxPages: 4, maxDepth: 5 })).toMatchObject({
      discovered: 4,
      completed: 2,
      failed: 1,
      skipped: 1,
      minDepth: 0,
      maxDepth: 1,
      pageLimitReached: true,
      depthLimitReached: false,
      stoppedByPageLimit: true,
    });
  });
});
