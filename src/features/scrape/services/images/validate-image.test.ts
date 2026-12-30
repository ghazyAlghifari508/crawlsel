import { describe, expect, it } from "vitest";
import {
  gifFile,
  icoFile,
  iconBitmap,
  pngFile,
  webpFile,
} from "~/features/scrape/tests/image-bytes";
import { SCRAPE_MAX_ASSET_BYTES } from "~/features/scrape/types/limits";
import { validateStoredImage } from "./validate-image";

describe("validateStoredImage", () => {
  it("verifies actual PNG bytes and rejects MIME mismatches", () => {
    const body = pngFile(320, 200);
    expect(validateStoredImage(body, "image/png")).toMatchObject({
      mimeType: "image/png",
      byteLength: body.length,
    });
    expect(validateStoredImage(body, "image/png").sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(() => validateStoredImage(body, "image/jpeg")).toThrowError(
      expect.objectContaining({ assetCode: "INVALID_IMAGE" }),
    );
  });

  it("accepts safe SVG bytes but rejects active or mismatched content", () => {
    const safe = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
    );
    expect(validateStoredImage(safe, "image/svg+xml").mimeType).toBe("image/svg+xml");
    expect(() =>
      validateStoredImage(Buffer.from("<svg><script>alert(1)</script></svg>"), "image/svg+xml"),
    ).toThrowError(expect.objectContaining({ assetCode: "UNSAFE_SVG" }));
    expect(() => validateStoredImage(pngFile(), "image/svg+xml")).toThrowError(
      expect.objectContaining({ assetCode: "INVALID_IMAGE" }),
    );
    expect(() => validateStoredImage(Buffer.from("not an image"), "image/png")).toThrowError(
      expect.objectContaining({ assetCode: "INVALID_IMAGE" }),
    );
  });

  it("rejects assets above the shared byte limit", () => {
    expect(() =>
      validateStoredImage(Buffer.alloc(SCRAPE_MAX_ASSET_BYTES + 1), "image/png"),
    ).toThrowError(expect.objectContaining({ assetCode: "IMAGE_TOO_LARGE" }));
  });

  it("accepts common JPEG MIME aliases while rejecting HTML disguised as PNG", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    expect(validateStoredImage(jpeg, "image/jpg").mimeType).toBe("image/jpeg");
    expect(validateStoredImage(jpeg, "image/pjpeg").mimeType).toBe("image/jpeg");
    expect(() =>
      validateStoredImage(Buffer.from("<!doctype html><html>error</html>"), "image/png"),
    ).toThrowError(expect.objectContaining({ assetCode: "INVALID_IMAGE" }));
  });

  it("accepts AVIF by its container brand and refuses HEIC as unsupported", () => {
    const container = (brand: string) => {
      const body = Buffer.alloc(32);
      body.writeUInt32BE(24, 0);
      body.write(`ftyp${brand}`, 4, "ascii");
      body.write(brand, 16, "ascii");
      return body;
    };
    expect(validateStoredImage(container("avif"), "image/avif").mimeType).toBe("image/avif");
    expect(() => validateStoredImage(container("heic"), "image/heic")).toThrowError(
      expect.objectContaining({ assetCode: "UNSUPPORTED_FORMAT" }),
    );
  });

  it("accepts ICO files with PNG or bitmap payloads under every icon label", () => {
    const icon = icoFile([iconBitmap(16, 16), pngFile(256, 256)]);
    for (const mime of [
      "image/x-icon",
      "image/vnd.microsoft.icon",
      "image/ico",
      "application/octet-stream",
    ]) {
      expect(validateStoredImage(icon, mime), mime).toMatchObject({
        mimeType: "image/x-icon",
        byteLength: icon.length,
      });
    }
    expect(() => validateStoredImage(icon, "image/png")).toThrowError(
      expect.objectContaining({ assetCode: "INVALID_IMAGE" }),
    );
  });

  it("stores a mislabelled favicon under its verified format", () => {
    const icon = "image/vnd.microsoft.icon";
    expect(validateStoredImage(pngFile(300, 300), icon).mimeType).toBe("image/png");
    expect(validateStoredImage(gifFile(16, 16), icon).mimeType).toBe("image/gif");
    expect(validateStoredImage(webpFile(32, 32), "").mimeType).toBe("image/webp");
    expect(() =>
      validateStoredImage(Buffer.from("<!doctype html><title>404</title>"), icon),
    ).toThrowError(expect.objectContaining({ assetCode: "INVALID_IMAGE" }));
  });

  it("rejects malformed ICO files", () => {
    const valid = icoFile([iconBitmap(32, 32)]);
    const outOfBounds = Buffer.from(valid);
    outOfBounds.writeUInt32LE(0xffffffff, 14);
    const oversizedClaim = Buffer.from(valid);
    oversizedClaim.writeInt32LE(60_000, 22 + 4);
    const hugeDirectory = Buffer.from("00000100ffff", "hex");
    const overlapsDirectory = Buffer.from(valid);
    overlapsDirectory.writeUInt32LE(0, 18);
    for (const body of [
      valid.subarray(0, 100),
      outOfBounds,
      oversizedClaim,
      hugeDirectory,
      overlapsDirectory,
      icoFile([Buffer.from("not an icon payload")]),
    ]) {
      expect(() => validateStoredImage(body, "image/x-icon")).toThrowError(
        expect.objectContaining({ assetCode: "INVALID_IMAGE" }),
      );
    }
  });

  it("separates unsupported image formats from invalid content", () => {
    expect(() => validateStoredImage(Buffer.from("II*\0payload"), "image/tiff")).toThrowError(
      expect.objectContaining({ assetCode: "UNSUPPORTED_FORMAT" }),
    );
    expect(() => validateStoredImage(Buffer.from("BM is just text"), "image/bmp")).toThrowError(
      expect.objectContaining({ assetCode: "INVALID_IMAGE" }),
    );
  });
});
