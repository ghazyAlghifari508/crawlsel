import { describe, expect, it } from "vitest";
import {
  extractPageTitle,
  forceDesktopViewport,
  inlineStyles,
  normalizePageTitle,
  prepareHtmlDocument,
  stylesheetLinks,
  withBaseHref,
} from "~/features/scrape/services/html/document";
import type { FetchedAsset } from "~/lib/fetch-html";

function cssAsset(url: string, body: string, contentType = "text/css"): FetchedAsset {
  return {
    body: Buffer.from(body, "utf8"),
    status: 200,
    contentType,
    finalUrl: url,
  };
}

describe("HTML document preparation", () => {
  it("extracts and normalizes titles with entity decoding and a hard bound", () => {
    expect(
      extractPageTitle("<html><head><title>  A &amp; B &#8212; <b>Page</b> </title></head></html>"),
    ).toBe("A & B — Page");
    expect(extractPageTitle("<html><head></head></html>")).toBeNull();
    expect(extractPageTitle("<title>   </title>")).toBeNull();
    expect(extractPageTitle(`<title>${"x".repeat(400)}</title>`)).toHaveLength(300);
    expect(normalizePageTitle("  spaced\n  title ")).toBe("spaced title");
    expect(normalizePageTitle(null)).toBeNull();
  });

  it("finds applicable stylesheet links relative to the page within the bound", () => {
    const html = `
      <link rel="stylesheet" href="assets/theme.css">
      <link rel="icon" href="/favicon.ico">
      <link rel="alternate stylesheet" href="/alternate.css">
      <link rel="stylesheet" href="/off.css" disabled="">
      <script>const tpl = '<link rel="stylesheet" href="/in-script.css">';</script>
      <!-- <link rel="stylesheet" href="/commented.css"> -->
      <link rel="StyleSheet" href="/second.css" media="print">
      ${'<link rel="stylesheet" href="/extra.css">'.repeat(10)}
    `;
    const links = stylesheetLinks(html, "https://sample.example/sub/index.html", 4);
    expect(links.map(({ href, media }) => [href, media])).toEqual([
      ["https://sample.example/sub/assets/theme.css", ""],
      ["https://sample.example/second.css", "print"],
      ["https://sample.example/extra.css", ""],
      ["https://sample.example/extra.css", ""],
    ]);
  });

  it("inlines every stylesheet after its link, keeping cascade order and media", async () => {
    const links = Array.from(
      { length: 12 },
      (_, index) => `<link rel="stylesheet" href="/s${index}.css">`,
    ).join("");
    const html = `<head>${links}<link rel="stylesheet" href="/print.css" media="print"><style>.x{}</style></head>`;
    const fetched: string[] = [];
    const inlined = await inlineStyles(html, "https://sample.example/", {
      resources: new Map([
        ["https://sample.example/s0.css", cssAsset("https://sample.example/s0.css", ".zero{}")],
      ]),
      fetchCss: async (url) => {
        fetched.push(url);
        return cssAsset(url, `.from-${url.split("/").at(-1)?.replace(".css", "")}{}`);
      },
    });
    expect(fetched).not.toContain("https://sample.example/s0.css");
    expect(inlined.match(/data-crawlsel-inline=/g)).toHaveLength(13);
    expect(inlined).toContain(
      '<link rel="stylesheet" href="/s0.css"><style data-crawlsel-inline="https://sample.example/s0.css">.zero{}</style><link rel="stylesheet" href="/s1.css">',
    );
    expect(inlined).toContain(
      'data-crawlsel-inline="https://sample.example/print.css" media="print">.from-print{}</style><style>.x{}</style>',
    );
  });

  it("inlines bounded CSS, rewrites relative CSS URLs and preserves the source link", async () => {
    const calls: Array<{ url: string; maxBytes: number | undefined }> = [];
    const html = `<html><head><link rel="stylesheet" href="/assets/theme.css"></head><body><h1>Hi</h1></body></html>`;
    const inlined = await inlineStyles(html, "https://sample.example/page", {
      fetchCss: async (url, options) => {
        calls.push({ url, maxBytes: options?.maxBytes });
        return cssAsset(
          url,
          `@font-face{src:url('./fonts/a.woff2')}.bg{background:url('../img/bg.png')}</style><script>bad()</script>`,
        );
      },
    });
    expect(calls).toEqual([
      { url: "https://sample.example/assets/theme.css", maxBytes: 1_500_000 },
    ]);
    expect(inlined).toContain('data-crawlsel-inline="https://sample.example/assets/theme.css"');
    expect(inlined).toContain("https://sample.example/assets/fonts/a.woff2");
    expect(inlined).toContain("https://sample.example/img/bg.png");
    expect(inlined).not.toMatch(/<\/style><script>/i);
    expect(inlined).toContain('<link rel="stylesheet" href="/assets/theme.css">');
    expect(inlined).toContain("<h1>Hi</h1>");
  });

  it("keeps documents intact when a stylesheet fails, is blocked or is not CSS", async () => {
    const html = `<html><head><link rel="stylesheet" href="/a.css"></head><body>Body</body></html>`;
    const failed = await inlineStyles(html, "https://sample.example/", {
      fetchCss: async () => {
        throw new Error("blocked");
      },
    });
    expect(failed).toBe(html);
    const wrongType = await inlineStyles(html, "https://sample.example/", {
      fetchCss: async (url) => cssAsset(url, "body{}", "text/html"),
    });
    expect(wrongType).toBe(html);
    const aborted = new AbortController();
    aborted.abort();
    let fetched = false;
    const cancelled = await inlineStyles(html, "https://sample.example/", {
      signal: aborted.signal,
      fetchCss: async (url) => {
        fetched = true;
        return cssAsset(url, "body{}");
      },
    });
    expect(fetched).toBe(false);
    expect(cancelled).toBe(html);
  });

  it("adds base href and a desktop viewport without duplicating existing tags", () => {
    const html = `<html><head><meta name="viewport" content="width=device-width"><base href="https://old.example/"></head><body>Body</body></html>`;
    const withBase = withBaseHref(html, "https://sample.example/path?a=1&b=2");
    expect(withBase.match(/<base\b/gi)).toHaveLength(1);
    expect(withBase).toContain('<base href="https://sample.example/path?a=1&amp;b=2">');
    const viewport = forceDesktopViewport(withBase);
    expect(viewport.match(/name=["']viewport["']/gi)).toHaveLength(1);
    expect(viewport).toContain('<meta name="viewport" content="width=1440">');
    expect(withBaseHref("<p>fragment</p>", "https://sample.example/")).toContain("<base href=");
    expect(forceDesktopViewport("<p>fragment</p>")).toContain(
      '<meta name="viewport" content="width=1440">',
    );
  });

  it("composes the downloadable document preparation steps", async () => {
    const html = `<html><head><title>Doc</title></head><body><p>Content</p></body></html>`;
    const prepared = await prepareHtmlDocument(html, "https://sample.example/final", {
      fetchCss: async () => cssAsset("https://sample.example/a.css", "body{color:red}"),
    });
    expect(prepared).toContain('<base href="https://sample.example/final">');
    expect(prepared).toContain('<meta name="viewport" content="width=1440">');
    expect(prepared).toContain("<p>Content</p>");
    expect(prepared).toContain("<title>Doc</title>");
  });
});
