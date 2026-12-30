import { describe, expect, it } from "vitest";
import { gifFile, icoFile, pngFile, webpFile } from "~/features/scrape/tests/image-bytes";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import type { RenderedImage } from "~/features/scrape/utils/images/candidates";
import { countExclusions, prepareImageCandidates } from "./prepare-candidates";

const TINY_PNG_DATA =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const PAGE = "https://example.com/";

function response(url: string, contentType: string, body: Buffer) {
  return [url, { body, status: 200, contentType, finalUrl: url }] as const;
}

function element(url: string, overrides: Partial<RenderedImage> = {}): RenderedImage {
  return { url, source: "img", alt: null, width: null, height: null, ...overrides };
}

describe("prepareImageCandidates", () => {
  it("merges unseen 2xx network image resources without exceeding candidate cap", () => {
    const resources = new Map([
      [
        "https://example.com/net-hero.webp",
        {
          body: webpFile(800, 600),
          status: 200,
          contentType: "image/webp",
          finalUrl: "https://example.com/net-hero.webp",
        },
      ],
      [
        "https://example.com/api/data",
        {
          body: Buffer.from("{}"),
          status: 200,
          contentType: "application/json",
          finalUrl: "https://example.com/api/data",
        },
      ],
      [
        "https://example.com/broken.png",
        {
          body: Buffer.from("no"),
          status: 404,
          contentType: "image/png",
          finalUrl: "https://example.com/broken.png",
        },
      ],
    ]);
    const prepared = prepareImageCandidates({
      rawImages: [
        {
          url: "/dom.png",
          source: "img",
          alt: "DOM",
          width: null,
          height: null,
        },
        {
          url: "javascript:alert(1)",
          source: "img",
          alt: null,
          width: null,
          height: null,
        },
      ],
      finalUrl: "https://example.com/page",
      classify: true,
      initialSkipped: { "blob-url": 1 },
      imageResources: resources,
    });
    expect(prepared.images.map((image) => image.url)).toEqual([
      "https://example.com/dom.png",
      "https://example.com/net-hero.webp",
    ]);
    expect(prepared.images[1]?.evidence.sources).toEqual(["network"]);
    expect(prepared.skipped).toEqual({ "blob-url": 1, "disallowed-url": 1 });
    expect(prepared.images.length).toBeLessThanOrEqual(SCRAPE_LIMITS.imageCandidates);
  });

  it("deduplicates valid data URLs and counts invalid ones as skipped", () => {
    const prepared = prepareImageCandidates({
      rawImages: [
        { url: TINY_PNG_DATA, source: "img", alt: "Dot", width: null, height: null },
        { url: TINY_PNG_DATA, source: "background", alt: null, width: null, height: null },
        { url: "data:text/html,<p>no</p>", source: "img", alt: null, width: null, height: null },
      ],
      finalUrl: "https://example.com/",
      classify: false,
    });
    expect(prepared.images).toHaveLength(1);
    expect(prepared.images[0]?.evidence.sources).toEqual(["img", "background"]);
    expect(prepared.dataPayloads.size).toBe(1);
    expect(prepared.skipped).toEqual({ "data-url-invalid": 1 });
  });

  it("excludes confirmed beacons and non-image traffic before retrieval", () => {
    const resources = new Map([
      response("https://tr.snapchat.com/p?pid=1&ev=PAGE_VIEW", "image/gif", gifFile()),
      response("https://tags.example.com/data?event=page_view", "image/gif", gifFile()),
      response("https://metrics.example.net/collect.gif?cid=1&tid=2", "image/gif", gifFile()),
      response("https://www.example.com/status?check=1", "image/gif", Buffer.alloc(0)),
      response("https://example.com/not-found.png", "text/html", Buffer.from("<html></html>")),
      response("https://cdn.example.net/sprite?v=2", "image/webp", webpFile(24, 24)),
    ]);
    const prepared = prepareImageCandidates({
      rawImages: [],
      finalUrl: PAGE,
      classify: true,
      imageResources: resources,
    });
    expect(prepared.images.map((image) => image.url)).toEqual([
      "https://cdn.example.net/sprite?v=2",
    ]);
    expect(countExclusions(prepared.excluded)).toEqual({
      "tracking-resource": 3,
      "non-image-response": 2,
    });
    expect(JSON.stringify(prepared.excluded)).not.toMatch(/PAGE_VIEW|cid=|check=/);
    expect([...resources.keys()]).toEqual(["https://cdn.example.net/sprite?v=2"]);
    expect(prepared.skipped).toEqual({});
  });

  it("excludes a tracking pixel in markup but keeps ambiguous small images", () => {
    const prepared = prepareImageCandidates({
      rawImages: [
        element("https://www.facebook.com/tr?id=1&ev=PageView", { declaredPixel: true }),
        element("https://www.facebook.com/images/logo.png"),
        element("/spacer.gif", { width: 1, height: 1 }),
        element("/avatar.png?uid=1&cid=2", { width: 40, height: 40 }),
        element("/favicon.ico", { source: "icon" }),
      ],
      finalUrl: PAGE,
      classify: true,
      imageResources: new Map([
        response("https://example.com/preload.gif", "image/gif", gifFile()),
        response("https://example.com/favicon.ico", "image/x-icon", icoFile([pngFile(1, 1)])),
      ]),
    });
    expect(prepared.images.map((image) => image.url)).toEqual([
      "https://www.facebook.com/images/logo.png",
      "https://example.com/spacer.gif",
      "https://example.com/avatar.png?uid=1&cid=2",
      "https://example.com/favicon.ico",
      "https://example.com/preload.gif",
    ]);
    expect(countExclusions(prepared.excluded)).toEqual({ "tracking-resource": 1 });
  });

  it("keeps a referenced image whose response is not an image", () => {
    const url = "https://example.com/hero.jpg";
    const prepared = prepareImageCandidates({
      rawImages: [element(url)],
      finalUrl: PAGE,
      classify: false,
      imageResources: new Map([response(url, "text/html", Buffer.from("<html></html>"))]),
    });
    expect(prepared.images.map((image) => image.url)).toEqual([url]);
    expect(prepared.excluded).toEqual([]);
  });

  it("merges DOM and network sightings and reports candidates beyond the cap", () => {
    const urls = Array.from(
      { length: SCRAPE_LIMITS.imageCandidates + 1 },
      (_, index) => `https://example.com/${index}.webp`,
    );
    const prepared = prepareImageCandidates({
      rawImages: [element("https://example.com/0.webp")],
      finalUrl: PAGE,
      classify: false,
      imageResources: new Map(urls.map((url) => response(url, "image/webp", webpFile(40, 40)))),
    });
    expect(prepared.images).toHaveLength(SCRAPE_LIMITS.imageCandidates);
    expect(prepared.images.filter((image) => image.url === urls[0])).toHaveLength(1);
    expect(prepared.skipped).toEqual({ "candidate-limit": 1 });
  });
});
