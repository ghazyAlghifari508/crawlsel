const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const JXL_CONTAINER = Buffer.from("0000000c4a584c200d0a870a", "hex");
const JP2_CONTAINER = Buffer.from("0000000c6a5020200d0a870a", "hex");
const SVG_ROOT =
  /^\s*(?:\ufeff)?(?:<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*|<!doctype[\s\S]*?>\s*)*<svg\b/i;
const SVG_PROBE_BYTES = 1024;

export type SupportedImageMime =
  | "image/png"
  | "image/jpeg"
  | "image/gif"
  | "image/webp"
  | "image/avif"
  | "image/svg+xml"
  | "image/x-icon";

export type ImageSignature =
  | { supported: true; mimeType: SupportedImageMime }
  /** A real image format that Crawlsel does not store. */
  | { supported: false; mimeType: string };

function supported(mimeType: SupportedImageMime): ImageSignature {
  return { supported: true, mimeType };
}

function startsWith(body: Buffer, prefix: Buffer): boolean {
  return body.length >= prefix.length && body.subarray(0, prefix.length).equals(prefix);
}

export function looksLikeSvg(body: Buffer): boolean {
  return SVG_ROOT.test(body.toString("utf8", 0, SVG_PROBE_BYTES));
}

function isoBrandSignature(body: Buffer): ImageSignature | null {
  const boxLength = body.readUInt32BE(0);
  const brandsEnd = Math.min(boxLength, body.length, 256);
  const brands = [body.toString("ascii", 8, 12)];
  for (let offset = 16; offset + 4 <= brandsEnd; offset += 4) {
    brands.push(body.toString("ascii", offset, offset + 4));
  }
  if (brands.some((brand) => brand === "avif" || brand === "avis")) return supported("image/avif");
  if (brands.some((brand) => /^(?:hei[cx]|hev[cx]|mif1)$/.test(brand))) {
    return { supported: false, mimeType: "image/heic" };
  }
  return null;
}

/**
 * Identifies an image by its leading bytes only. A match says what the content
 * claims to be; `validateStoredImage` still verifies its structure.
 */
export function detectImageSignature(body: Buffer): ImageSignature | null {
  if (startsWith(body, PNG_SIGNATURE)) return supported("image/png");
  if (body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) {
    return supported("image/jpeg");
  }
  if (/^GIF8[79]a$/.test(body.toString("ascii", 0, 6))) return supported("image/gif");
  if (body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP") {
    return supported("image/webp");
  }
  if (body.length >= 6 && body.readUInt32LE(0) === 0x00010000 && body.readUInt16LE(4) > 0) {
    return supported("image/x-icon");
  }
  if (body.length >= 16 && body.toString("ascii", 4, 8) === "ftyp") return isoBrandSignature(body);
  if (looksLikeSvg(body)) return supported("image/svg+xml");
  const head = body.toString("latin1", 0, 4);
  if (head === "II*\0" || head === "MM\0*") return { supported: false, mimeType: "image/tiff" };
  // "BM" alone also starts ordinary text, so the declared file size must agree.
  if (head.startsWith("BM") && body.length >= 26 && body.readUInt32LE(2) === body.length) {
    return { supported: false, mimeType: "image/bmp" };
  }
  if (startsWith(body, JXL_CONTAINER) || (body[0] === 0xff && body[1] === 0x0a)) {
    return { supported: false, mimeType: "image/jxl" };
  }
  if (startsWith(body, JP2_CONTAINER)) return { supported: false, mimeType: "image/jp2" };
  return null;
}

/**
 * Walks PNG chunks without decoding pixels. Returns the offset just past IEND,
 * or null when the header, pixel data or terminator is missing or truncated.
 */
export function findPngEnd(body: Buffer): number | null {
  if (
    body.length < 33 ||
    !startsWith(body, PNG_SIGNATURE) ||
    body.toString("ascii", 12, 16) !== "IHDR" ||
    body.readUInt32BE(8) !== 13 ||
    body.readUInt32BE(16) === 0 ||
    body.readUInt32BE(20) === 0
  ) {
    return null;
  }
  let offset = 8;
  let hasData = false;
  while (offset + 12 <= body.length) {
    const length = body.readUInt32BE(offset);
    const type = body.toString("ascii", offset + 4, offset + 8);
    if (offset + 12 + length > body.length) return null;
    if (type === "IDAT" && length > 0) hasData = true;
    offset += 12 + length;
    if (type === "IEND") return length === 0 && hasData ? offset : null;
  }
  return null;
}
