import type { ImageEvidence } from "~/db/schema";

/**
 * Bounded rendered-image discovery result. Mirrors the reference capture
 * contract: `source` records where the candidate was observed so provenance
 * survives deduplication and classification.
 */
export interface RenderedImage {
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  source: string;
}

type DiscoveredImageClassification = "icon" | "logo" | null;

export interface DiscoveredImage {
  url: string;
  width: number | null;
  height: number | null;
  classification: DiscoveredImageClassification;
  evidence: ImageEvidence;
}

export type ScrapeImageOutcome = "complete" | "partial" | "empty" | "all-failed";

export interface ImageResultCountInput {
  url: string;
  artifactId: string | null;
  status: "queued" | "completed" | "failed";
}

export interface ImageResultCounts {
  discoveredImages: number;
  processedImages: number;
  savedImages: number;
  failedResources: number;
  pendingImages: number;
  duplicateCandidates: number;
}

/**
 * Parses a W3C srcset value into candidate URLs. Split boundaries preserve
 * descriptor lists while keeping comma-containing transformation URLs intact.
 */
export function parseSrcsetCandidates(srcset: string): string[] {
  if (!srcset.trim()) return [];
  const urls: string[] = [];
  for (const part of srcset.trim().split(/,\s+(?=\S)|(?<=\s\d+(?:\.\d+)?[wx])\s*,\s*/i)) {
    const url = part.trim().split(/\s+/)[0]?.replace(/,+$/, "");
    if (url) urls.push(url);
  }
  return urls;
}

/**
 * Normalizes a relative or absolute image candidate to a hash-free public
 * HTTP(S) URL. Inline fragment references and credentialed URLs are rejected.
 */
export function normalizeImageCandidateUrl(raw: string, baseUrl?: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("#") || /^%23/i.test(trimmed)) return null;
  try {
    const url = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    const lastSegment = url.pathname.split("/").pop() ?? "";
    if (/^%23/i.test(lastSegment)) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Deduplicates image candidates by normalized URL while merging provenance and
 * deterministic evidence-based classification. Ambiguous images stay
 * unclassified; classifications are never invented.
 */
export function normalizeImageCandidates(
  candidates: readonly RenderedImage[],
  classify: boolean,
): DiscoveredImage[] {
  const images = new Map<string, DiscoveredImage>();
  for (const candidate of candidates) {
    const normalizedUrl = normalizeImageCandidateUrl(candidate.url);
    if (!normalizedUrl) continue;
    const existing = images.get(normalizedUrl);
    const sources = [...new Set([...(existing?.evidence.sources ?? []), candidate.source])];
    const isIcon = classify && sources.includes("icon");
    const alt = existing?.evidence.alt ?? candidate.alt;
    const isLogo = classify && !!alt && /\blogo\b/i.test(alt);
    images.set(normalizedUrl, {
      url: normalizedUrl,
      width: existing?.width ?? candidate.width,
      height: existing?.height ?? candidate.height,
      classification: isIcon ? "icon" : isLogo ? "logo" : null,
      evidence: {
        sources,
        alt,
        ...(isIcon
          ? { classificationReason: "HTML link rel icon" }
          : isLogo
            ? { classificationReason: "Image alt identifies logo" }
            : {}),
      },
    });
  }
  return [...images.values()];
}

/**
 * A page with no images is a truthful empty result; candidates that all fail
 * verification are not. The two outcomes remain distinguishable.
 */
export function classifyImageOutcome(discovered: number, verified: number): ScrapeImageOutcome {
  if (discovered === 0) return "empty";
  if (verified === 0) return "all-failed";
  if (verified < discovered) return "partial";
  return "complete";
}

/** Counts durable image rows against the discovered candidate set. */
export function imageResultCounts(
  rows: readonly ImageResultCountInput[],
  candidates: readonly { url: string }[],
): ImageResultCounts {
  const discoveredImages = new Set([...rows, ...candidates].map((image) => image.url)).size;
  const uniqueCandidates = new Set(candidates.map((image) => image.url)).size;
  return {
    discoveredImages,
    processedImages: rows.filter(
      (image) =>
        (image.status === "completed" && image.artifactId !== null) || image.status === "failed",
    ).length,
    savedImages: rows.filter((image) => image.status === "completed" && image.artifactId !== null)
      .length,
    failedResources: rows.filter((image) => image.status === "failed").length,
    pendingImages: Math.max(
      0,
      discoveredImages -
        rows.filter(
          (image) =>
            (image.status === "completed" && image.artifactId !== null) ||
            image.status === "failed",
        ).length,
    ),
    duplicateCandidates: candidates.length - uniqueCandidates,
  };
}

const FORMAT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
};

/** Maps a sniffed MIME type to the short format label stored with the image. */
export function imageFormatForMime(mimeType: string): string | null {
  const normalized = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  return FORMAT_BY_MIME[normalized] ?? null;
}

/** Provides safe filename extensions only for verified stored formats. */
export function imageExtensionForFormat(format: string | null): string {
  if (!format) return "bin";
  const normalized = format.toLowerCase();
  if (normalized === "jpeg") return "jpg";
  if (/^[a-z0-9]{2,5}$/.test(normalized)) return normalized;
  return "bin";
}
