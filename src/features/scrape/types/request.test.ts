import { describe, expect, it } from "vitest";
import {
  normalizeScrapeInput,
  parseScrapeRequest,
  scrapeRequestSchema,
} from "~/features/scrape/types/request";
import { ExtractionError } from "~/lib/errors";

describe("scrape request contract", () => {
  it("defaults legacy requests to design and preserves all five design settings", () => {
    const defaults = scrapeRequestSchema.parse({ url: "sample.example" });
    expect(defaults).toMatchObject({
      mode: "design",
      settings: {
        viewport: "desktop",
        theme: "auto",
        depth: "standard",
        focus: "complete",
        codeReference: "both",
      },
    });
    const settings = {
      viewport: "both",
      theme: "both",
      depth: "detailed",
      focus: "components",
      codeReference: "css",
    };
    expect(
      scrapeRequestSchema.parse({
        url: "sample.example",
        mode: "design",
        settings,
      }),
    ).toMatchObject({ settings });
  });

  it.each([
    { viewport: "tablet" },
    { theme: "sepia" },
    { depth: "unlimited" },
    { focus: "other" },
    { codeReference: "v3" },
    { waitMs: 1 },
  ])("rejects unsupported design settings %j", (settings) => {
    expect(
      scrapeRequestSchema.safeParse({
        url: "sample.example",
        mode: "design",
        settings,
      }).success,
    ).toBe(false);
  });

  it("normalizes domains while preserving explicit protocol, path and query", () => {
    expect(normalizeScrapeInput("sample.example:8080/path")).toBe(
      "https://sample.example:8080/path",
    );
    expect(normalizeScrapeInput(" sample.example/path?q=1 ")).toBe(
      "https://sample.example/path?q=1",
    );
    expect(normalizeScrapeInput("http://sub.sample.example/path#frag")).toBe(
      "http://sub.sample.example/path",
    );
  });

  it.each([
    "ftp://sample.example",
    "javascript:alert(1)",
    "https://user:password@sample.example",
    "https://localhost",
    "http://127.0.0.1",
    "http://10.1.2.3",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]",
    "http://[fd00::1]",
    "https://https://sample.example",
    "",
  ])("rejects unsafe or malformed input %s", (url) => {
    expect(scrapeRequestSchema.safeParse({ url, mode: "html" }).success).toBe(false);
  });

  it("rejects explicit unknown modes and unknown settings", () => {
    expect(scrapeRequestSchema.safeParse({ url: "sample.example", mode: "other" }).success).toBe(
      false,
    );
    expect(
      scrapeRequestSchema.safeParse({
        url: "sample.example",
        mode: "images",
        settings: { includeIframes: true },
      }).success,
    ).toBe(false);
  });

  it("preserves depth zero and include flags for crawl", () => {
    const parsed = scrapeRequestSchema.parse({
      url: "sample.example",
      mode: "crawl",
      settings: { maxDepth: 0, includeLinks: false, includeImages: false },
    });
    expect(parsed.mode).toBe("crawl");
    if (parsed.mode !== "crawl") throw new Error("Unexpected mode");
    expect(parsed.settings.maxDepth).toBe(0);
    expect(parsed.settings.includeLinks).toBe(false);
    expect(parsed.settings.includeImages).toBe(false);
    expect(parsed.settings.followSubdomains).toBe(false);
  });

  it.each([0, -1, 1.5, 51, 1_000_000])("rejects invalid max pages %s", (maxPages) => {
    expect(
      scrapeRequestSchema.safeParse({
        url: "sample.example",
        mode: "crawl",
        settings: { maxPages },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid regex syntax and unbounded waits", () => {
    expect(
      scrapeRequestSchema.safeParse({
        url: "sample.example",
        mode: "crawl",
        settings: { urlRegex: "[" },
      }).success,
    ).toBe(false);
    expect(
      scrapeRequestSchema.safeParse({
        url: "sample.example",
        mode: "html",
        settings: { waitMs: 10_001 },
      }).success,
    ).toBe(false);
  });

  it("accepts valid requests for all four modes with bounded defaults", () => {
    const html = scrapeRequestSchema.parse({ url: "sample.example", mode: "html" });
    const images = scrapeRequestSchema.parse({ url: "sample.example", mode: "images" });
    const crawl = scrapeRequestSchema.parse({ url: "sample.example", mode: "crawl" });
    expect(html).toMatchObject({ settings: { waitMs: 0, includeIframes: false } });
    expect(images).toMatchObject({
      settings: { waitMs: 0, measureResolution: true, classifyType: true },
    });
    expect(crawl).toMatchObject({
      settings: {
        maxPages: 10,
        maxDepth: 2,
        urlRegex: "",
        mainContentOnly: true,
      },
    });
  });

  it("wraps validation failures in a typed extraction error", () => {
    expect(() =>
      parseScrapeRequest({ url: "sample.example", mode: "images", settings: { waitMs: -1 } }),
    ).toThrow(ExtractionError);
    try {
      parseScrapeRequest({ url: "sample.example", mode: "images", settings: { waitMs: -1 } });
    } catch (error) {
      expect(error).toMatchObject({ code: "INVALID_REQUEST", source: "request" });
    }
  });
});
