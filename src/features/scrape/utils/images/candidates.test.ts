import { describe, expect, it } from "vitest";
import {
  classifyImageOutcome,
  imageExtensionForFormat,
  imageFormatForMime,
  imageResultCounts,
  limitedImageCount,
  mergeImageSkipCounts,
  normalizeImageCandidates,
  normalizeImageCandidateUrl,
  parseSrcsetCandidates,
  parseSrcsetEntries,
  pickBestSrcsetEntry,
  type RenderedImage,
  totalSkippedCount,
} from "./candidates";

describe("image candidate normalization", () => {
  it("normalizes public URLs, strips fragments and deduplicates merged evidence", () => {
    expect(normalizeImageCandidateUrl("../logo.png#hero", "https://example.com/a/page")).toBe(
      "https://example.com/logo.png",
    );
    expect(normalizeImageCandidateUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeImageCandidateUrl("https://user:pass@example.com/a.png")).toBeNull();
    expect(normalizeImageCandidateUrl("#fragment", "https://example.com/")).toBeNull();

    const candidates: RenderedImage[] = [
      {
        url: "https://example.com/logo.png",
        source: "img",
        alt: "Company logo",
        width: null,
        height: null,
      },
      {
        url: "https://example.com/logo.png#size",
        source: "img",
        alt: "Company logo",
        width: null,
        height: null,
      },
      { url: "https://example.com/icon.svg", source: "icon", alt: null, width: null, height: null },
      {
        url: "https://example.com/photo.jpg",
        source: "img",
        alt: "landscape photo",
        width: null,
        height: null,
      },
    ];
    const normalized = normalizeImageCandidates(candidates, true);
    expect(normalized).toHaveLength(3);
    expect(normalized[0]).toMatchObject({
      url: "https://example.com/logo.png",
      classification: "logo",
      evidence: { sources: ["img"] },
    });
    expect(normalized[1]).toMatchObject({
      classification: "icon",
      evidence: { classificationReason: "HTML link rel icon" },
    });
    expect(normalized[2]?.classification).toBeNull();
    expect(
      normalizeImageCandidates(candidates, false).every((image) => !image.classification),
    ).toBe(true);
  });

  it("parses responsive descriptors and preserves comma-containing transformation URLs", () => {
    expect(parseSrcsetCandidates("small.png 1x, large.png 2x")).toEqual(["small.png", "large.png"]);
    expect(parseSrcsetCandidates("https://img.example/w=100,h=50 1x, other.jpg 2x")).toEqual([
      "https://img.example/w=100,h=50",
      "other.jpg",
    ]);
    expect(
      parseSrcsetEntries(
        "data:image/png;base64,AAA 1x, /hero-1200.webp 1200w, /hero-400.webp 400w",
      ),
    ).toEqual([
      { url: "data:image/png;base64,AAA", descriptor: "1x", density: 1 },
      { url: "/hero-1200.webp", descriptor: "1200w", width: 1200 },
      { url: "/hero-400.webp", descriptor: "400w", width: 400 },
    ]);
    expect(
      pickBestSrcsetEntry(parseSrcsetEntries("/hero-400.webp 400w, /hero-1200.webp 1200w"))?.url,
    ).toBe("/hero-1200.webp");
    expect(parseSrcsetCandidates(" ")).toEqual([]);
  });

  it("merges and totals skipped candidate counts", () => {
    const merged = mergeImageSkipCounts(
      { "blob-url": 1, "unsupported-scheme": 2 },
      { deadline: 3, "blob-url": 2 },
    );
    expect(merged).toEqual({ "blob-url": 3, "unsupported-scheme": 2, deadline: 3 });
    expect(totalSkippedCount(merged)).toBe(8);
    expect(totalSkippedCount(undefined)).toBe(0);
  });
});

describe("image result outcomes and metadata labels", () => {
  it("keeps empty, partial, complete and all-failed outcomes distinct", () => {
    expect(classifyImageOutcome(0, 0)).toBe("empty");
    expect(classifyImageOutcome(3, 0)).toBe("all-failed");
    expect(classifyImageOutcome(3, 1)).toBe("partial");
    expect(classifyImageOutcome(3, 3)).toBe("complete");
    expect(classifyImageOutcome(3, 3, 2)).toBe("partial");
    expect(classifyImageOutcome(0, 0, 2)).toBe("empty");
  });

  it("counts only limit omissions as limited and identical bytes as duplicate assets", () => {
    expect(
      limitedImageCount({ "candidate-limit": 2, deadline: 3, "blob-url": 4, "invalid-url": 5 }),
    ).toBe(5);
    expect(
      imageResultCounts(
        [
          { url: "https://example.com/a.png", artifactId: "same", status: "completed" },
          { url: "https://cdn.example.com/a.png", artifactId: "same", status: "completed" },
        ],
        [],
      ),
    ).toMatchObject({ savedImages: 2, duplicateAssets: 1, failedResources: 0 });
  });

  it("counts raw provenance separately from unique retrieval candidates", () => {
    expect(
      imageResultCounts(
        [{ url: "https://example.com/a.png", artifactId: "a", status: "completed" }],
        [
          { url: "https://example.com/a.png" },
          { url: "https://example.com/a.png" },
          { url: "https://example.com/a.png" },
        ],
      ),
    ).toMatchObject({
      discoveredImages: 1,
      processedImages: 1,
      savedImages: 1,
      failedResources: 0,
      pendingImages: 0,
      duplicateCandidates: 2,
    });
  });

  it("counts real persisted rows and pending candidates", () => {
    expect(
      imageResultCounts(
        [
          { url: "https://example.com/a.png", artifactId: "a", status: "completed" },
          { url: "https://example.com/b.png", artifactId: null, status: "failed" },
        ],
        [
          { url: "https://example.com/a.png" },
          { url: "https://example.com/b.png" },
          { url: "https://example.com/c.png" },
        ],
      ),
    ).toEqual({
      discoveredImages: 3,
      processedImages: 2,
      savedImages: 1,
      failedResources: 1,
      pendingImages: 1,
      duplicateCandidates: 0,
      duplicateAssets: 0,
    });
  });

  it("keeps queued rows pending instead of counting them as processed or failed", () => {
    expect(
      imageResultCounts(
        [
          {
            url: "https://example.com/retry.png",
            artifactId: null,
            status: "queued",
          },
          {
            url: "https://example.com/failed.png",
            artifactId: null,
            status: "failed",
          },
        ],
        [{ url: "https://example.com/retry.png" }, { url: "https://example.com/failed.png" }],
      ),
    ).toEqual({
      discoveredImages: 2,
      processedImages: 1,
      savedImages: 0,
      failedResources: 1,
      pendingImages: 1,
      duplicateCandidates: 0,
      duplicateAssets: 0,
    });
  });

  it("only derives safe format labels from verified MIME types", () => {
    expect(imageFormatForMime("IMAGE/JPEG; charset=binary")).toBe("jpg");
    expect(imageFormatForMime("image/tiff")).toBeNull();
    expect(imageExtensionForFormat("jpeg")).toBe("jpg");
    expect(imageExtensionForFormat("../../unsafe")).toBe("bin");
  });
});
