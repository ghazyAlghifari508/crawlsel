import { describe, expect, it } from "vitest";
import { icoFile, iconBitmap, pngFile } from "~/features/scrape/tests/image-bytes";
import { readImageDimensions } from "./image-dimensions";

function png(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(13, 0);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    len,
    Buffer.from("IHDR", "ascii"),
    ihdr,
    Buffer.alloc(4),
  ]);
}

function gif(width: number, height: number): Buffer {
  const buf = Buffer.alloc(14);
  buf.write("GIF89a", 0, "ascii");
  buf.writeUInt16LE(width, 6);
  buf.writeUInt16LE(height, 8);
  return buf;
}

function jpeg(width: number, height: number): Buffer {
  const buf = Buffer.from([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x03,
    0x01,
    0x22,
    0x00,
    0x02,
    0x11,
    0x01,
    0x03,
    0x11,
    0x01,
    0xff,
    0xd9,
  ]);
  return buf;
}

function webpVp8x(width: number, height: number): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return buf;
}

describe("readImageDimensions", () => {
  it("reads intrinsic dimensions from supported binary formats", () => {
    expect(readImageDimensions(png(640, 480), "image/png")).toEqual({ width: 640, height: 480 });
    expect(readImageDimensions(gif(120, 80), "image/gif")).toEqual({ width: 120, height: 80 });
    expect(readImageDimensions(jpeg(1920, 1080), "image/jpeg")).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(readImageDimensions(webpVp8x(800, 600), "image/webp")).toEqual({
      width: 800,
      height: 600,
    });
    expect(readImageDimensions(icoFile([pngFile(256, 256)]), "image/x-icon")).toEqual({
      width: 256,
      height: 256,
    });
  });

  it("reads explicit SVG numeric dimensions and refuses to fabricate missing ones", () => {
    expect(
      readImageDimensions(
        Buffer.from('<svg width="48" height="32px" viewBox="0 0 100 100"></svg>'),
        "image/svg+xml",
      ),
    ).toEqual({ width: 48, height: 32 });
    expect(
      readImageDimensions(Buffer.from('<svg viewBox="0 0 100 100"><rect/></svg>'), "image/svg+xml"),
    ).toBeNull();
    expect(readImageDimensions(Buffer.from([0, 1, 2]), "image/png")).toBeNull();
    expect(readImageDimensions(Buffer.alloc(32), "image/avif")).toBeNull();
  });

  it("represents an ICO by its largest usable image and never by a broken entry", () => {
    const icon = icoFile([iconBitmap(16, 16), iconBitmap(48, 48), iconBitmap(32, 32)]);
    expect(readImageDimensions(icon, "image/x-icon")).toEqual({ width: 48, height: 48 });
    const directoryOnly = Buffer.alloc(22);
    directoryOnly.writeUInt32LE(0x00010000, 0);
    directoryOnly.writeUInt16LE(1, 4);
    expect(readImageDimensions(directoryOnly, "image/x-icon")).toBeNull();
  });
});
