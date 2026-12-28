import { describe, expect, it } from "vitest";
import { imageDataUrlCanonicalKey, isDataUrl, parseImageDataUrl } from "./data-url";

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("parseImageDataUrl", () => {
  it("decodes valid base64 and percent-encoded image data URLs", () => {
    const rawPng = `data:image/png;base64,${TINY_PNG_B64}`;
    expect(isDataUrl(rawPng)).toBe(true);
    const parsedPng = parseImageDataUrl(rawPng);
    expect(parsedPng).not.toBeNull();
    expect(parsedPng?.mimeType).toBe("image/png");
    expect(parsedPng?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(parsedPng?.canonicalUrl).toBe(rawPng);

    const rawSvg =
      "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%2F%3E%3C%2Fsvg%3E";
    const parsedSvg = parseImageDataUrl(rawSvg);
    expect(parsedSvg?.mimeType).toBe("image/svg+xml");
    expect(parsedSvg?.body.toString("utf8")).toContain("<svg");
  });

  it("canonicalizes oversized data URLs by sha256 while rejecting payloads beyond maxBytes", () => {
    const bigValid = `data:image/png;base64,${"AAAA".repeat(1200)}`;
    const parsed = parseImageDataUrl(bigValid, 10_000);
    expect(parsed?.canonicalUrl).toMatch(/^data:image\/png;sha256=[a-f0-9]{64}$/);
    expect(imageDataUrlCanonicalKey(bigValid, 10_000)).toBe(parsed?.canonicalUrl);
    expect(parseImageDataUrl(bigValid, 100)).toBeNull();
  });

  it("rejects non-image, malformed, empty and invalid-base64 data URLs", () => {
    expect(parseImageDataUrl("data:text/html,<script>1</script>")).toBeNull();
    expect(parseImageDataUrl("data:image/png;base64,")).toBeNull();
    expect(parseImageDataUrl("data:image/png;base64,!!!invalid!!!")).toBeNull();
    expect(parseImageDataUrl("data:,")).toBeNull();
    expect(parseImageDataUrl("https://example.com/a.png")).toBeNull();
    expect(isDataUrl("https://example.com/a.png")).toBe(false);
  });
});
