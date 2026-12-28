import { createHash } from "node:crypto";
import { SCRAPE_MAX_ASSET_BYTES } from "~/features/scrape/types/limits";
import { ExtractionError } from "~/lib/errors";

export type ImageAssetFailureCode = "INVALID_IMAGE" | "UNSAFE_SVG" | "IMAGE_TOO_LARGE";

/**
 * Validation failure carrying the deterministic image-specific failure code
 * that is persisted on the scrape_images row. The base code still maps to the
 * shared artifact error contract.
 */
export class ImageValidationError extends ExtractionError {
  readonly assetCode: ImageAssetFailureCode;

  constructor(assetCode: ImageAssetFailureCode, message: string) {
    super(assetCode === "IMAGE_TOO_LARGE" ? "ARTIFACT_TOO_LARGE" : "ARTIFACT_INVALID", message, {
      failureReason: assetCode === "IMAGE_TOO_LARGE" ? "artifact-too-large" : "artifact-invalid",
    });
    this.name = "ImageValidationError";
    this.assetCode = assetCode;
  }
}

function hasCompletePngChunks(body: Buffer): boolean {
  let offset = 8;
  let hasData = false;
  while (offset + 12 <= body.length) {
    const length = body.readUInt32BE(offset);
    const type = body.toString("ascii", offset + 4, offset + 8);
    if (offset + 12 + length > body.length) return false;
    if (type === "IDAT" && length > 0) hasData = true;
    offset += 12 + length;
    if (type === "IEND") {
      return length === 0 && hasData && offset === body.length;
    }
  }
  return false;
}

function hasValidJpegEnding(body: Buffer): boolean {
  let end = body.length;
  while (end > 4 && [0x00, 0x09, 0x0a, 0x0d, 0x20].includes(body[end - 1] ?? -1)) {
    end -= 1;
  }
  return end >= 4 && body[end - 2] === 0xff && body[end - 1] === 0xd9;
}

function decodeNumericEntities(input: string): string {
  return input.replace(
    /&#(?:x([0-9a-f]+)|(\d+));?/gi,
    (_, hex: string | undefined, dec: string | undefined) => {
      const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(dec ?? "", 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return "";
      return code <= 0x20 ? " " : String.fromCodePoint(code);
    },
  );
}

const UNSAFE_SVG_PATTERN =
  /<\s*\/?\s*(?:script|foreignObject|iframe|frame|frameset|object|embed|applet|audio|video|meta|link|base)\b|\bon[a-z0-9_-]+\s*=|<\s*(?:set|animate|animateTransform|animateMotion)\b[^>]*\battributeName\s*=\s*["']?\s*(?:xlink:)?(?:href|on[a-z0-9_-]+)/i;
const UNSAFE_SVG_URI_PATTERN =
  /(?:javascript|vbscript)\s*:|\bdata\s*:\s*(?!image\/(?:png|jpeg|jpg|gif|webp|avif)(?:[;,]|$))|\b(?:xlink:)?href\s*=\s*["']?\s*(?:https?:|\/\/|[a-z][a-z0-9+.-]*:(?!image\/(?:png|jpeg|jpg|gif|webp|avif)(?:[;,]|$)))|\burl\(\s*["']?\s*(?:https?:|\/\/|data\s*:\s*(?!image\/(?:png|jpeg|jpg|gif|webp|avif)(?:[;,]|$)))|@import\b/i;

function invalidImage(
  message = "Image content does not match an allowed format.",
  assetCode: ImageAssetFailureCode = "INVALID_IMAGE",
): ImageValidationError {
  return new ImageValidationError(assetCode, message);
}

function validateSafeSvg(body: Buffer): void {
  const raw = body.toString("utf8");
  if (!body.length || raw.includes("\u0000") || raw.includes("\ufffd")) {
    throw invalidImage();
  }
  if (/<!(?:doctype|entity)\b/i.test(raw)) {
    throw invalidImage(
      "SVG is rejected because DOCTYPE/ENTITY declarations are not allowed.",
      "UNSAFE_SVG",
    );
  }
  const withoutComments = raw
    .replace(/^\ufeff/, "")
    .replace(/^(?:\s*<\?xml[\s\S]*?\?>|\s*<!--[\s\S]*?-->)+/i, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  if (!/^<svg\b[^>]*>[\s\S]*<\/svg>$/i.test(withoutComments) || /<html\b/i.test(withoutComments)) {
    throw invalidImage();
  }
  if (
    UNSAFE_SVG_PATTERN.test(withoutComments) ||
    UNSAFE_SVG_URI_PATTERN.test(decodeNumericEntities(withoutComments).replace(/\s+/g, " "))
  ) {
    throw invalidImage(
      "SVG is rejected because it contains unsafe elements or attributes.",
      "UNSAFE_SVG",
    );
  }
}

export interface ValidatedImage {
  mimeType: string;
  byteLength: number;
  sha256: string;
}

export function validateStoredImage(body: Buffer, declaredMime: string): ValidatedImage {
  if (body.length > SCRAPE_MAX_ASSET_BYTES) {
    throw new ImageValidationError("IMAGE_TOO_LARGE", "Image exceeds the allowed size limit.");
  }
  const mime = declaredMime.split(";")[0]?.trim().toLowerCase() ?? "";
  const looksLikeSvg =
    /^\s*(?:\ufeff)?(?:<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*|<!doctype[\s\S]*?>\s*)*<svg\b/i.test(
      body.toString("utf8", 0, 1024),
    );
  if (mime === "image/svg+xml" || looksLikeSvg) {
    if (mime !== "image/svg+xml" || !looksLikeSvg) {
      throw invalidImage();
    }
    validateSafeSvg(body);
    return {
      mimeType: "image/svg+xml",
      byteLength: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
    };
  }
  const isAvif =
    body.length >= 24 &&
    body.toString("ascii", 4, 8) === "ftyp" &&
    body.readUInt32BE(0) >= 16 &&
    body.readUInt32BE(0) <= body.length &&
    body.readUInt32BE(0) % 4 === 0 &&
    [
      8,
      ...Array.from({ length: (body.readUInt32BE(0) - 16) / 4 }, (_, index) => 16 + index * 4),
    ].some((offset) => ["avif", "avis"].includes(body.toString("ascii", offset, offset + 4)));
  let mimeType: string | null = null;
  if (
    body.length >= 33 &&
    body.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    body.toString("ascii", 12, 16) === "IHDR" &&
    body.readUInt32BE(8) === 13 &&
    body.readUInt32BE(16) > 0 &&
    body.readUInt32BE(20) > 0 &&
    hasCompletePngChunks(body)
  ) {
    mimeType = "image/png";
  } else if (
    body.length >= 4 &&
    body[0] === 0xff &&
    body[1] === 0xd8 &&
    body[2] === 0xff &&
    hasValidJpegEnding(body)
  ) {
    mimeType = "image/jpeg";
  } else if (
    body.length >= 14 &&
    ["GIF87a", "GIF89a"].includes(body.toString("ascii", 0, 6)) &&
    body[body.length - 1] === 0x3b
  ) {
    mimeType = "image/gif";
  } else if (
    body.length >= 20 &&
    body.toString("ascii", 0, 4) === "RIFF" &&
    body.toString("ascii", 8, 12) === "WEBP" &&
    ["VP8 ", "VP8L", "VP8X"].includes(body.toString("ascii", 12, 16)) &&
    body.readUInt32LE(4) >= 12 &&
    body.readUInt32LE(4) + 8 <= body.length &&
    body.length - (body.readUInt32LE(4) + 8) <= 1
  ) {
    mimeType = "image/webp";
  } else if (isAvif) {
    mimeType = "image/avif";
  } else if (body.length >= 22 && body.readUInt32LE(0) === 0x00010000 && body.readUInt16LE(4) > 0) {
    mimeType = "image/x-icon";
  }
  if (
    !mimeType ||
    (mime !== mimeType &&
      !(mimeType === "image/jpeg" && (mime === "image/jpg" || mime === "image/pjpeg")) &&
      !(
        mimeType === "image/x-icon" &&
        (mime === "image/vnd.microsoft.icon" || mime === "image/ico")
      ))
  ) {
    throw invalidImage();
  }
  return {
    mimeType,
    byteLength: body.length,
    sha256: createHash("sha256").update(body).digest("hex"),
  };
}
