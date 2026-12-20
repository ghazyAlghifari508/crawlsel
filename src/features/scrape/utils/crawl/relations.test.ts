import { describe, expect, it } from "vitest";
import type { CrawlPageContent } from "~/db/schema";
import type { CrawlStoredPage } from "~/features/scrape/types/crawl";
import { buildCrawlRelations, shortCrawlLabel } from "./relations";

function page(
  url: string,
  parentUrl: string | null,
  depth: number,
  options?: { title?: string | null; outgoing?: string[] },
): CrawlStoredPage {
  const outgoing = options?.outgoing ?? [];
  const content: CrawlPageContent = {
    description: null,
    headings: [],
    text: "",
    links: outgoing,
    images: [],
    patterns: [],
    outgoingPages: outgoing,
  };
  return {
    id: url,
    url,
    parentUrl,
    depth,
    status: "completed",
    title: options?.title ?? null,
    httpStatus: 200,
    content,
    error: null,
    failureCode: null,
  };
}

describe("buildCrawlRelations", () => {
  it("separates discovery edges from links observed in page HTML", () => {
    const pages = [
      page("https://example.test/", null, 0, {
        title: "Home",
        outgoing: ["https://example.test/pricing"],
      }),
      page("https://example.test/pricing", "https://example.test/", 1, {
        title: "Pricing",
        outgoing: ["https://example.test/docs"],
      }),
      page("https://example.test/docs", "https://example.test/", 1, { title: "Docs" }),
    ];
    const relations = buildCrawlRelations(pages);
    expect(relations.primaryEdges).toEqual([
      { from: "https://example.test/", to: "https://example.test/pricing", kind: "primary" },
      { from: "https://example.test/", to: "https://example.test/docs", kind: "primary" },
    ]);
    expect(relations.secondaryEdges).toEqual([
      { from: "https://example.test/pricing", to: "https://example.test/docs", kind: "cross" },
    ]);
  });

  it("never repeats an edge that is already a discovery relationship", () => {
    const pages = [
      page("https://example.test/", null, 0, {
        outgoing: ["https://example.test/pricing", "https://example.test/pricing"],
      }),
      page("https://example.test/pricing", "https://example.test/", 1),
    ];
    const relations = buildCrawlRelations(pages);
    expect(relations.primaryEdges).toHaveLength(1);
    expect(relations.secondaryEdges).toHaveLength(0);
  });

  it("drops self links and links to pages outside the crawl result", () => {
    const pages = [
      page("https://example.test/", null, 0, {
        outgoing: [
          "https://example.test/",
          "https://example.test/missing",
          "https://external.test/other",
        ],
      }),
    ];
    const relations = buildCrawlRelations(pages);
    expect(relations.primaryEdges).toHaveLength(0);
    expect(relations.secondaryEdges).toHaveLength(0);
  });

  it("keeps a page with a missing parent free of a discovery edge", () => {
    const relations = buildCrawlRelations([
      page("https://example.test/", null, 0),
      page("https://example.test/orphan", "https://example.test/never-crawled", 1),
    ]);
    const orphan = relations.byUrl.get("https://example.test/orphan");
    expect(relations.primaryEdges).toHaveLength(0);
    expect(orphan?.foundFrom).toBeNull();
    expect(orphan?.incomingCount).toBe(0);
  });

  it("terminates on circular links and keeps every edge unique", () => {
    const relations = buildCrawlRelations([
      page("https://example.test/a", "https://example.test/b", 1, {
        outgoing: ["https://example.test/b", "https://example.test/a"],
      }),
      page("https://example.test/b", "https://example.test/a", 1, {
        outgoing: ["https://example.test/a"],
      }),
    ]);
    const keys = [...relations.primaryEdges, ...relations.secondaryEdges].map(
      (edge) => `${edge.from}->${edge.to}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("https://example.test/a->https://example.test/a");
  });

  it("counts discovery and observed links separately from the extra ones", () => {
    const relations = buildCrawlRelations([
      page("https://example.test/", null, 0, {
        outgoing: ["https://example.test/pricing"],
      }),
      page("https://example.test/pricing", "https://example.test/", 1, {
        outgoing: ["https://example.test/docs"],
      }),
      page("https://example.test/docs", "https://example.test/", 1, {
        outgoing: ["https://example.test/pricing"],
      }),
    ]);
    const pricing = relations.byUrl.get("https://example.test/pricing");
    const home = relations.byUrl.get("https://example.test/");
    expect(pricing?.foundFrom?.url).toBe("https://example.test/");
    expect(pricing?.foundFrom?.label).toBe("example.test");
    expect(pricing?.outgoingCount).toBe(1);
    expect(pricing?.incomingCount).toBe(2);
    expect(pricing?.additionalOutgoing.map((item) => item.url)).toEqual([
      "https://example.test/docs",
    ]);
    expect(pricing?.additionalIncoming.map((item) => item.url)).toEqual([
      "https://example.test/docs",
    ]);
    expect(pricing?.additionalCount).toBe(2);
    expect(home?.foundFrom).toBeNull();
    expect(home?.outgoingCount).toBe(2);
    expect(home?.incomingCount).toBe(0);
  });

  it("marks observed equal-depth links as cross links and different-depth links as secondary", () => {
    const relations = buildCrawlRelations([
      page("https://example.test/", null, 0),
      page("https://example.test/a", "https://example.test/", 1, {
        outgoing: ["https://example.test/b"],
      }),
      page("https://example.test/b", "https://example.test/", 1),
      page("https://example.test/c", "https://example.test/", 1, {
        outgoing: ["https://example.test/deep"],
      }),
      page("https://example.test/other", "https://example.test/", 1),
      page("https://example.test/deep", "https://example.test/other", 2),
    ]);
    expect(
      relations.secondaryEdges.find((edge) => edge.to === "https://example.test/b")?.kind,
    ).toBe("cross");
    expect(
      relations.secondaryEdges.find((edge) => edge.to === "https://example.test/deep")?.kind,
    ).toBe("secondary");
  });

  it("truncates long labels but keeps the full title available to callers", () => {
    const long = "a".repeat(200);
    expect(shortCrawlLabel(long, "https://example.test/").length).toBeLessThanOrEqual(29);
    expect(shortCrawlLabel("Complete title", "https://example.test/")).toBe("Complete title");
  });
});
