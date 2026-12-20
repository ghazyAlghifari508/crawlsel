import { describe, expect, it } from "vitest";
import { createSitePolicy } from "~/features/scrape/services/images/site-policy";
import { validateStoredImage } from "~/features/scrape/services/images/validate-image";
import { rewriteCssUrls } from "~/features/scrape/utils/css-urls";
import {
  assessHtmlCapture,
  classifyEmptyCapture,
  classifyNavigationFailure,
  htmlCaptureFailureMessage,
  httpStatusMessage,
  isTimeoutError,
} from "~/features/scrape/utils/html-capture-assessment";
import { crawlDelaySeconds, robotsAllows } from "~/features/scrape/utils/robots";
import { ExtractionError } from "~/lib/errors";

describe("robots policy", () => {
  it("matches the crawlsel user agent token and wildcard groups", () => {
    const rules = "User-agent: CrawlselBot\nDisallow: /private\nAllow: /private/public\n";
    expect(robotsAllows(rules, "/private")).toBe(false);
    expect(robotsAllows(rules, "/private/public/page")).toBe(true);
    expect(robotsAllows(rules, "/other")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /\n", "/anything")).toBe(false);
    expect(robotsAllows("User-agent: otherbot\nDisallow: /\n", "/anything")).toBe(true);
  });

  it("reads the crawl delay only from matching groups", () => {
    expect(crawlDelaySeconds("User-agent: *\nCrawl-delay: 5\n")).toBe(5);
    expect(crawlDelaySeconds("User-agent: crawlsel\nCrawl-delay: 2\n")).toBe(2);
    expect(crawlDelaySeconds("User-agent: otherbot\nCrawl-delay: 5\n")).toBe(0);
    expect(crawlDelaySeconds("User-agent: *\nDisallow: /\n")).toBe(0);
    expect(crawlDelaySeconds("User-agent: *\nCrawl-delay: 1.5\n")).toBe(1.5);
    expect(crawlDelaySeconds("User-agent: *\nCrawl-delay: abc\n")).toBe(0);
  });
});

describe("HTML capture assessment", () => {
  const filler = "<p>lorem ipsum dolor sit amet consectetur</p>".repeat(6);
  const wrap = (body: string, head = "") => `<html><head>${head}</head><body>${body}</body></html>`;

  it("accepts documents with visible text or embedded media", () => {
    expect(assessHtmlCapture(wrap(filler)).hasMeaningfulContent).toBe(true);
    expect(assessHtmlCapture(wrap('<img src="hero.png" alt="Hero">')).hasMeaningfulContent).toBe(
      true,
    );
    expect(
      assessHtmlCapture(wrap('<div style="background-image:url(hero.jpg)"></div>'))
        .hasMeaningfulContent,
    ).toBe(true);
  });

  it("rejects empty shells, script-only pages, style-only pages and comments", () => {
    const shell = wrap(
      '<div id="__next"></div>',
      `<style>${".app{display:flex}".repeat(20)}</style>`,
    );
    expect(assessHtmlCapture(shell)).toMatchObject({
      hasMeaningfulContent: false,
      reason: "no-meaningful-content",
    });
    expect(
      assessHtmlCapture(wrap("<div></div>", "<script>const x='long payload text here';</script>"))
        .hasMeaningfulContent,
    ).toBe(false);
    expect(
      assessHtmlCapture(wrap("<div></div>", "<style>.x{content:'long text here'}</style>"))
        .hasMeaningfulContent,
    ).toBe(false);
    expect(assessHtmlCapture("<html><body></body></html>").reason).toBe("too-small");
  });

  it("classifies failures and HTTP statuses without inventing evidence", () => {
    expect(classifyNavigationFailure({ timedOut: true, status: 0 })).toBe(
      "WEBSITE_NAVIGATION_TIMEOUT",
    );
    expect(classifyNavigationFailure({ timedOut: false, status: 0 })).toBe("WEBSITE_BLOCKED");
    expect(classifyNavigationFailure({ timedOut: false, status: 200 })).toBeNull();
    expect(classifyNavigationFailure({ timedOut: true, status: 404 })).toBe("WEBSITE_NOT_FOUND");
    expect(
      classifyEmptyCapture({ reason: "ok", resourceLoadTimedOut: true, captureAssetFailures: 0 }),
    ).toEqual({ code: "NO_ANALYZABLE_CONTENT", failureReason: "resource-load-timeout" });
    expect(
      classifyEmptyCapture({ reason: "ok", resourceLoadTimedOut: false, captureAssetFailures: 2 }),
    ).toEqual({ code: "ASSET_FETCH_FAILED", failureReason: "asset-unavailable" });
    expect(
      classifyEmptyCapture({
        reason: "too-small",
        resourceLoadTimedOut: false,
        captureAssetFailures: 0,
      }),
    ).toEqual({
      code: "NO_ANALYZABLE_CONTENT",
      failureReason: "too-small",
    });
    expect(
      htmlCaptureFailureMessage({ bytes: 40, hasMeaningfulContent: false, reason: "too-small" }),
    ).toMatch(/smaller/i);
    expect(httpStatusMessage(429, 30)).toMatch(/30 seconds/);
    expect(httpStatusMessage(403)).toMatch(/denied/i);
    expect(isTimeoutError(Object.assign(new Error(), { name: "TimeoutError" }))).toBe(true);
    expect(isTimeoutError(new Error())).toBe(false);
  });
});

describe("CSS URL rewriting", () => {
  it("resolves relative url() and @import targets against the document base", () => {
    const css = `@import "theme.css"; .hero{background:url('/img/a.png')} .icon{background:url(data:image/png;base64,AA)}`;
    const out = rewriteCssUrls(
      css,
      "https://sample.example/css/main.css",
      (target) => `proxied:${target}`,
    );
    expect(out).toContain("proxied:https://sample.example/css/theme.css");
    expect(out).toContain("proxied:https://sample.example/img/a.png");
    expect(out).toContain("data:image/png;base64,AA");
  });
});

describe("site policy", () => {
  const response = (
    overrides: Partial<{ status: number; body: string; contentType: string; retryAfter?: string }>,
  ) => ({
    status: overrides.status ?? 200,
    body: Buffer.from(overrides.body ?? ""),
    contentType: overrides.contentType ?? "text/plain",
    finalUrl: "https://sample.example/robots.txt",
    ...(overrides.retryAfter ? { retryAfter: overrides.retryAfter } : {}),
  });

  it("treats non-429 4xx as no published rules and enforces disallow rules", async () => {
    const allowPolicy = createSitePolicy(undefined, async () => response({ status: 404 }));
    await expect(allowPolicy("https://sample.example/image.png")).resolves.toBe(true);

    const disallowPolicy = createSitePolicy(undefined, async () =>
      response({ body: "User-agent: *\nDisallow: /private\n" }),
    );
    await expect(disallowPolicy("https://sample.example/private/a.png")).rejects.toMatchObject({
      code: "WEBSITE_ACCESS_DENIED",
    });
  });

  it("fails closed on 429/5xx, wrong robots content type and crawl delay", async () => {
    const rateLimited = createSitePolicy(undefined, async () =>
      response({ status: 429, retryAfter: "15" }),
    );
    await expect(rateLimited("https://sample.example/a.png")).rejects.toMatchObject({
      code: "WEBSITE_RATE_LIMITED",
      retryAfterSeconds: 15,
    });
    const serverError = createSitePolicy(undefined, async () => response({ status: 500 }));
    await expect(serverError("https://sample.example/a.png")).rejects.toMatchObject({
      code: "WEBSITE_SERVER_ERROR",
    });
    const wrongType = createSitePolicy(undefined, async () =>
      response({ body: "User-agent: *\n", contentType: "text/html" }),
    );
    await expect(wrongType("https://sample.example/a.png")).rejects.toMatchObject({
      code: "ASSET_FETCH_FAILED",
    });
    const delayed = createSitePolicy(undefined, async () =>
      response({ body: "User-agent: crawlsel\nCrawl-delay: 10\n" }),
    );
    await expect(delayed("https://sample.example/a.png")).rejects.toMatchObject({
      code: "ASSET_FETCH_FAILED",
    });
  });
});

describe("stored image validation", () => {
  const png = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
    "hex",
  );

  it("sniffs actual PNG bytes and rejects false MIME claims", () => {
    expect(validateStoredImage(png, "image/png")).toMatchObject({
      mimeType: "image/png",
      byteLength: png.length,
    });
    expect(() => validateStoredImage(png, "image/jpeg")).toThrow(ExtractionError);
    expect(() => validateStoredImage(Buffer.from("<html>invalid</html>"), "image/png")).toThrow(
      ExtractionError,
    );
  });

  it("fails closed on unsafe SVG, empty and oversized bytes", () => {
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"),
      Buffer.from("<!DOCTYPE svg [<!ENTITY x 'y'>]><svg></svg>"),
      Buffer.alloc(15_000_001),
    ]) {
      expect(() => validateStoredImage(bytes, "image/svg+xml")).toThrow(ExtractionError);
    }
  });

  it("accepts a static safe SVG only when declared and shaped as SVG", () => {
    const svg = Buffer.from(
      "<svg xmlns='http://www.w3.org/2000/svg'><rect width='10' height='10'/></svg>",
    );
    expect(validateStoredImage(svg, "image/svg+xml").mimeType).toBe("image/svg+xml");
    expect(() => validateStoredImage(svg, "image/png")).toThrow(ExtractionError);
  });
});
