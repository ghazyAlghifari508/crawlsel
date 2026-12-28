export interface ImageDimensions {
  width: number;
  height: number;
}

function validDimension(value: number): number | null {
  return Number.isInteger(value) && value > 0 && value <= 65_536 ? value : null;
}

function toDimensions(width: number, height: number): ImageDimensions | null {
  const w = validDimension(width);
  const h = validDimension(height);
  return w !== null && h !== null ? { width: w, height: h } : null;
}

function readPngDimensions(body: Buffer): ImageDimensions | null {
  if (body.length < 24) return null;
  if (body.toString("ascii", 12, 16) !== "IHDR") return null;
  return toDimensions(body.readUInt32BE(16), body.readUInt32BE(20));
}

function readGifDimensions(body: Buffer): ImageDimensions | null {
  if (body.length < 10) return null;
  return toDimensions(body.readUInt16LE(6), body.readUInt16LE(8));
}

function isJpegSofMarker(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function readJpegDimensions(body: Buffer): ImageDimensions | null {
  let offset = 2;
  while (offset + 4 <= body.length) {
    if (body[offset] !== 0xff) return null;
    while (offset < body.length && body[offset] === 0xff) offset += 1;
    if (offset >= body.length) return null;
    const marker = body[offset] ?? 0;
    offset += 1;
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    if (offset + 2 > body.length) return null;
    const segmentLength = body.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > body.length) return null;
    if (isJpegSofMarker(marker) && segmentLength >= 7) {
      const height = body.readUInt16BE(offset + 3);
      const width = body.readUInt16BE(offset + 5);
      return toDimensions(width, height);
    }
    if (marker === 0xda) return null;
    offset += segmentLength;
  }
  return null;
}

function readWebpDimensions(body: Buffer): ImageDimensions | null {
  if (body.length < 30) return null;
  const chunk = body.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    const width = 1 + body.readUIntLE(24, 3);
    const height = 1 + body.readUIntLE(27, 3);
    return toDimensions(width, height);
  }
  if (chunk === "VP8L") {
    if (body[20] !== 0x2f) return null;
    const bits = body.readUInt32LE(21);
    const width = 1 + (bits & 0x3fff);
    const height = 1 + ((bits >> 14) & 0x3fff);
    return toDimensions(width, height);
  }
  if (chunk === "VP8 ") {
    if (body[23] !== 0x9d || body[24] !== 0x01 || body[25] !== 0x2a) return null;
    const width = body.readUInt16LE(26) & 0x3fff;
    const height = body.readUInt16LE(28) & 0x3fff;
    return toDimensions(width, height);
  }
  return null;
}

function readIcoDimensions(body: Buffer): ImageDimensions | null {
  if (body.length < 22) return null;
  const count = body.readUInt16LE(4);
  let best: ImageDimensions | null = null;
  let bestArea = 0;
  for (let i = 0; i < count; i += 1) {
    const entryOffset = 6 + i * 16;
    if (entryOffset + 16 > body.length) break;
    const width = body[entryOffset] || 256;
    const height = body[entryOffset + 1] || 256;
    const candidate = toDimensions(width, height);
    if (candidate && candidate.width * candidate.height > bestArea) {
      bestArea = candidate.width * candidate.height;
      best = candidate;
    }
  }
  return best;
}

function parseSvgNumericAttr(tag: string, name: "width" | "height"): number | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i").exec(tag);
  const raw = match?.[1]?.trim();
  if (!raw) return null;
  const numeric = /^(\d+(?:\.\d+)?)(?:px)?$/i.exec(raw);
  if (!numeric?.[1]) return null;
  return validDimension(Math.round(Number(numeric[1])));
}

function readSvgDimensions(body: Buffer): ImageDimensions | null {
  const head = body.toString("utf8", 0, Math.min(body.length, 4096));
  const match = /<svg\b[^>]*>/i.exec(head);
  if (!match?.[0]) return null;
  const width = parseSvgNumericAttr(match[0], "width");
  const height = parseSvgNumericAttr(match[0], "height");
  return width !== null && height !== null ? { width, height } : null;
}

/**
 * Extracts verified intrinsic pixel dimensions from validated image bytes
 * without invoking a browser or image-decoding dependency. Returns null when
 * a format does not expose simple header dimensions (such as AVIF without full
 * ISOBMFF box parsing or SVGs without explicit numeric width/height).
 */
export function readImageDimensions(body: Buffer, mimeType: string): ImageDimensions | null {
  const mime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime === "image/png") return readPngDimensions(body);
  if (mime === "image/gif") return readGifDimensions(body);
  if (mime === "image/jpeg") return readJpegDimensions(body);
  if (mime === "image/webp") return readWebpDimensions(body);
  if (mime === "image/x-icon") return readIcoDimensions(body);
  if (mime === "image/svg+xml") return readSvgDimensions(body);
  return null;
}
