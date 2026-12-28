import { describe, expect, it } from "vitest";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { prepareImageCandidates } from "./prepare-candidates";

const TINY_PNG_DATA =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("prepareImageCandidates", () => {
  it("merges unseen 2xx network image resources without exceeding candidate cap", () => {
    const resources = new Map([
      [
        "https://example.com/net-hero.webp",
        {
          body: Buffer.from("webp"),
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
});
