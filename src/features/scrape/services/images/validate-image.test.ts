import { describe, expect, it } from "vitest";
import { SCRAPE_MAX_ASSET_BYTES } from "~/features/scrape/types/limits";
import { validateStoredImage } from "./validate-image";

function png(width = 1, height = 1): Buffer {
  const chunk = (type: string, data = Buffer.alloc(0)): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", Buffer.from([1, 2, 3, 4])),
    chunk("IEND"),
  ]);
}

describe("validateStoredImage", () => {
  it("verifies actual PNG bytes and rejects MIME mismatches", () => {
    const body = png(320, 200);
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
    expect(() => validateStoredImage(png(), "image/svg+xml")).toThrowError(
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
});
