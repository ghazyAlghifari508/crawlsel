import { createHash } from "node:crypto";
import { SCRAPE_MAX_ASSET_BYTES } from "~/features/scrape/types/limits";
import { ExtractionError } from "~/lib/errors";
import { readIcoRepresentations } from "./ico";
import {
  detectImageSignature,
  findPngEnd,
  looksLikeSvg,
  type SupportedImageMime,
} from "./image-signature";

export type ImageAssetFailureCode =
  "INVALID_IMAGE" | "UNSUPPORTED_FORMAT" | "UNSAFE_SVG" | "IMAGE_TOO_LARGE";

const MIME_ALIASES: Readonly<Record<string, SupportedImageMime>> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/vnd.microsoft.icon": "image/x-icon",
  "image/ico": "image/x-icon",
};
/** Labels that make no format claim, so the verified signature decides alone. */
const UNTYPED_MIMES: ReadonlySet<string> = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
]);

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
  mimeType: SupportedImageMime;
  byteLength: number;
  sha256: string;
}

function hasAvifBrand(body: Buffer): boolean {
  if (body.length < 24 || body.toString("ascii", 4, 8) !== "ftyp") return false;
  const boxLength = body.readUInt32BE(0);
  if (boxLength < 16 || boxLength > body.length || boxLength % 4 !== 0) return false;
  for (let offset = 8; offset < boxLength; offset += offset === 8 ? 8 : 4) {
    if (["avif", "avis"].includes(body.toString("ascii", offset, offset + 4))) return true;
  }
  return false;
}

function hasCompleteWebpContainer(body: Buffer): boolean {
  if (body.length < 20) return false;
  const containerLength = body.readUInt32LE(4);
  return (
    ["VP8 ", "VP8L", "VP8X"].includes(body.toString("ascii", 12, 16)) &&
    containerLength >= 12 &&
    containerLength + 8 <= body.length &&
    body.length - (containerLength + 8) <= 1
  );
}

const RASTER_STRUCTURE: Readonly<
  Record<Exclude<SupportedImageMime, "image/svg+xml">, (body: Buffer) => boolean>
> = {
  "image/png": (body) => findPngEnd(body) === body.length,
  "image/jpeg": hasValidJpegEnding,
  "image/gif": (body) => body.length >= 14 && body[body.length - 1] === 0x3b,
  "image/webp": hasCompleteWebpContainer,
  "image/avif": hasAvifBrand,
  "image/x-icon": (body) => readIcoRepresentations(body).length > 0,
};

/**
 * Accepts a declared type that agrees with the verified signature. Icon labels
 * are accepted for any verified raster format because `/favicon.ico` often
 * holds a PNG; the stored type is always the verified one. Any other
 * contradiction between the label and the bytes is rejected.
 */
function acceptsDeclaredMime(declared: string, verified: SupportedImageMime): boolean {
  const canonical = MIME_ALIASES[declared] ?? declared;
  return canonical === verified || canonical === "image/x-icon" || UNTYPED_MIMES.has(declared);
}

function validated(body: Buffer, mimeType: SupportedImageMime): ValidatedImage {
  return {
    mimeType,
    byteLength: body.length,
    sha256: createHash("sha256").update(body).digest("hex"),
  };
}

export function validateStoredImage(body: Buffer, declaredMime: string): ValidatedImage {
  if (body.length > SCRAPE_MAX_ASSET_BYTES) {
    throw new ImageValidationError("IMAGE_TOO_LARGE", "Image exceeds the allowed size limit.");
  }
  const declared = declaredMime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (declared === "image/svg+xml" || looksLikeSvg(body)) {
    if (declared !== "image/svg+xml" || !looksLikeSvg(body)) throw invalidImage();
    validateSafeSvg(body);
    return validated(body, "image/svg+xml");
  }
  const signature = detectImageSignature(body);
  if (signature && !signature.supported) {
    throw invalidImage("The image format is not supported.", "UNSUPPORTED_FORMAT");
  }
  if (
    !signature ||
    signature.mimeType === "image/svg+xml" ||
    !RASTER_STRUCTURE[signature.mimeType](body) ||
    !acceptsDeclaredMime(declared, signature.mimeType)
  ) {
    throw invalidImage();
  }
  return validated(body, signature.mimeType);
}
