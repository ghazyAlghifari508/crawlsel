import { createHash } from "node:crypto";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";

const ALLOWED_DATA_IMAGE_MIMES: Readonly<Record<string, string>> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/gif": "image/gif",
  "image/webp": "image/webp",
  "image/avif": "image/avif",
  "image/svg+xml": "image/svg+xml",
  "image/x-icon": "image/x-icon",
  "image/vnd.microsoft.icon": "image/x-icon",
  "image/ico": "image/x-icon",
};

const DATA_URL_KEY_MAX_CHARS = 4096;
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

export interface ParsedImageDataUrl {
  mimeType: string;
  body: Buffer;
  sha256: string;
  /** Compact canonical identifier suitable for persistence inside url varchar/zod limits. */
  canonicalUrl: string;
}

export function isDataUrl(raw: string): boolean {
  return /^data:/i.test(raw.trim());
}

/**
 * Parses and decodes a `data:image/*` URL with strict size bounds checked
 * before decoding. Returns null for unsupported MIME types, malformed payloads,
 * or payloads that exceed `maxBytes`.
 */
export function parseImageDataUrl(
  raw: string,
  maxBytes: number = SCRAPE_LIMITS.imageDataUrlMaxBytes,
): ParsedImageDataUrl | null {
  const trimmed = raw.trim();
  if (!/^data:/i.test(trimmed)) return null;
  const commaIndex = trimmed.indexOf(",");
  if (commaIndex === -1) return null;

  const meta = trimmed.slice(5, commaIndex);
  const payload = trimmed.slice(commaIndex + 1);
  if (!payload) return null;

  const segments = meta
    .split(";")
    .map((segment) => segment.trim())
    .filter(Boolean);
  const declaredMime = segments[0]?.toLowerCase() ?? "";
  const mimeType = ALLOWED_DATA_IMAGE_MIMES[declaredMime];
  if (!mimeType) return null;

  const lastSegment = segments[segments.length - 1]?.toLowerCase();
  const isBase64 = lastSegment === "base64";
  const body = isBase64
    ? decodeBase64Bounded(payload, maxBytes)
    : decodePercentBounded(payload, maxBytes);
  if (!body || body.byteLength === 0 || body.byteLength > maxBytes) return null;

  const sha256 = createHash("sha256").update(body).digest("hex");
  const canonicalUrl =
    trimmed.length <= DATA_URL_KEY_MAX_CHARS ? trimmed : `data:${mimeType};sha256=${sha256}`;
  return { mimeType, body, sha256, canonicalUrl };
}

function decodeBase64Bounded(payload: string, maxBytes: number): Buffer | null {
  const compact = payload.replace(/\s+/g, "");
  if (!compact || compact.length % 4 === 1) return null;
  const estimatedBytes = Math.floor((compact.length * 3) / 4);
  // Reject oversized input before allocating a decoded buffer.
  if (estimatedBytes > maxBytes + 2) return null;
  if (!BASE64_PATTERN.test(compact)) return null;
  const body = Buffer.from(compact, "base64");
  return body.byteLength > maxBytes ? null : body;
}

function decodePercentBounded(payload: string, maxBytes: number): Buffer | null {
  if (payload.length > maxBytes * 3) return null;
  try {
    const decoded = decodeURIComponent(payload);
    if (decoded.length > maxBytes) return null;
    const body = Buffer.from(decoded, "utf8");
    return body.byteLength > maxBytes ? null : body;
  } catch {
    return null;
  }
}

/**
 * Returns a stable key for deduplicating `data:` URLs without storing raw
 * megabyte strings in database rows.
 */
export function imageDataUrlCanonicalKey(
  raw: string,
  maxBytes: number = SCRAPE_LIMITS.imageDataUrlMaxBytes,
): string | null {
  return parseImageDataUrl(raw, maxBytes)?.canonicalUrl ?? null;
}
