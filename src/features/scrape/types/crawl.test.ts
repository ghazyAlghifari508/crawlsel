import { describe, expect, it } from "vitest";
import {
  crawlPageDetailSchema,
  crawlPageSummarySchema,
  crawlScopeInfoSchema,
  parseCrawlPageResponse,
  parseCrawlPagesResponse,
} from "./crawl";
import { parseScrapeStatusResponse } from "./detail";

const summary = {
  id: "page-1",
  url: "https://example.test/",
  parentUrl: null,
  depth: 0,
  status: "completed" as const,
  title: "Home",
  httpStatus: 200,
  error: null,
  failureCode: null,
  outgoingPages: ["https://example.test/about"],
  updatedAt: "2026-12-21T00:00:00.000Z",
};

const content = {
  description: "Home description",
  headings: ["Home"],
  headingLevels: [{ level: 1, text: "Home" }],
  sections: [{ title: "Home", level: 1, text: "Body" }],
  text: "Body",
  links: ["https://example.test/about"],
  internalLinks: ["https://example.test/about"],
  externalLinks: [],
  images: ["https://example.test/logo.png"],
  patterns: ["nav"],
  outgoingPages: ["https://example.test/about"],
};

describe("crawl wire contracts", () => {
  it("parses valid summaries, details, scopes, and API envelopes", () => {
    expect(crawlPageSummarySchema.parse(summary)).toMatchObject(summary);
    expect(crawlPageDetailSchema.parse({ ...summary, content })).toMatchObject({ content });
    expect(
      crawlScopeInfoSchema.parse({
        maxPages: 10,
        maxDepth: 2,
        followSubdomains: false,
        urlRegex: "",
      }),
    ).toMatchObject({ maxPages: 10 });
    expect(parseCrawlPageResponse({ page: { ...summary, content } })?.id).toBe("page-1");
    expect(parseCrawlPagesResponse({ pages: [{ ...summary, content }] })).toHaveLength(1);
    expect(parseCrawlPageResponse({ page: { ...summary, status: "unknown" } })).toBeNull();
    expect(parseCrawlPagesResponse({ pages: "invalid" })).toBeNull();
  });

  it("rejects oversized or malformed content and keeps detail defaults", () => {
    expect(
      crawlPageDetailSchema.safeParse({
        ...summary,
        content: { ...content, text: "x".repeat(12_001) },
      }).success,
    ).toBe(false);
    expect(crawlPageDetailSchema.safeParse({ ...summary, content: null }).success).toBe(true);
    const parsed = parseScrapeStatusResponse({
      scrape: {
        id: "scrape-1",
        sourceUrl: "https://example.test/",
        domain: "example.test",
        title: null,
        mode: "crawl",
        status: "completed",
        metadata: { mode: "crawl" },
        createdAt: "2026-12-21T00:00:00.000Z",
        updatedAt: "2026-12-21T00:00:05.000Z",
      },
    });
    expect(parsed).toMatchObject({ pages: [], crawlScope: null });
  });
});
