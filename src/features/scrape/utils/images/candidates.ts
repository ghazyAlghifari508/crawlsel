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
  /** The markup sizes the element to at most one pixel. */
  declaredPixel?: boolean;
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

export type ScrapeImageSkipReason =
  | "unsupported-scheme"
  | "blob-url"
  | "invalid-url"
  | "disallowed-url"
  | "data-url-invalid"
  | "data-url-too-large"
  | "candidate-limit"
  | "deadline";

export type ImageSkipCounts = Partial<Record<ScrapeImageSkipReason, number>>;

/** Why a candidate is not an image asset of the page, and so never a failure. */
export type ImageExclusionReason = "tracking-resource" | "non-image-response";

export type ImageExclusionCounts = Partial<Record<ImageExclusionReason, number>>;

const LIMIT_SKIP_REASONS: readonly ScrapeImageSkipReason[] = [
  "candidate-limit",
  "data-url-too-large",
  "deadline",
];

/** Relevant images left out only because an extraction limit was reached. */
export function limitedImageCount(counts: ImageSkipCounts): number {
  return LIMIT_SKIP_REASONS.reduce((total, reason) => total + (counts[reason] ?? 0), 0);
}

export function mergeImageSkipCounts(
  base: ImageSkipCounts | undefined,
  extra: ImageSkipCounts | undefined,
): ImageSkipCounts {
  const merged: ImageSkipCounts = { ...base };
  if (!extra) return merged;
  for (const [key, value] of Object.entries(extra)) {
    if (typeof value === "number" && value > 0) {
      const reason = key as ScrapeImageSkipReason;
      merged[reason] = (merged[reason] ?? 0) + value;
    }
  }
  return merged;
}

export function totalSkippedCount(counts: ImageSkipCounts | undefined): number {
  if (!counts) return 0;
  let total = 0;
  for (const value of Object.values(counts)) {
    if (typeof value === "number" && value > 0) total += value;
  }
  return total;
}

export interface SrcsetEntry {
  url: string;
  descriptor: string;
  width?: number;
  density?: number;
}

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
  /** Saved URLs whose bytes were already stored under another URL. */
  duplicateAssets: number;
}

function parseDescriptor(descriptor: string): { width?: number; density?: number } {
  const trimmed = descriptor.trim();
  const widthMatch = /^(\d+)w$/i.exec(trimmed);
  if (widthMatch?.[1]) {
    const width = Number.parseInt(widthMatch[1], 10);
    if (Number.isFinite(width) && width > 0) return { width };
  }
  const densityMatch = /^(\d+(?:\.\d+)?)x$/i.exec(trimmed);
  if (densityMatch?.[1]) {
    const density = Number.parseFloat(densityMatch[1]);
    if (Number.isFinite(density) && density > 0) return { density };
  }
  return {};
}

/**
 * Stateful parser for HTML `srcset` values based on the WHATWG candidate
 * string algorithm. Preserves commas inside `data:` URLs and CDN transform
 * paths (e.g. `w=100,h=50`) while extracting optional width/density descriptors.
 */
export function parseSrcsetEntries(srcset: string): SrcsetEntry[] {
  const trimmed = srcset.trim();
  if (!trimmed) return [];
  const entries: SrcsetEntry[] = [];
  let i = 0;
  const len = trimmed.length;
  while (i < len) {
    while (i < len && (trimmed[i] === "," || /\s/.test(trimmed[i] ?? ""))) i += 1;
    if (i >= len) break;
    const start = i;
    const isData = trimmed.slice(i, i + 5).toLowerCase() === "data:";
    while (i < len && !/\s/.test(trimmed[i] ?? "")) {
      if (!isData && trimmed[i] === "," && (i + 1 >= len || /\s/.test(trimmed[i + 1] ?? ""))) {
        break;
      }
      i += 1;
    }
    const rawUrl = trimmed.slice(start, i);
    const trailingComma = rawUrl.endsWith(",");
    const url = rawUrl.replace(/,+$/, "");
    let descriptor = "";
    if (!trailingComma) {
      while (i < len && /\s/.test(trimmed[i] ?? "")) i += 1;
      const descStart = i;
      let parens = 0;
      while (i < len) {
        const ch = trimmed[i];
        if (ch === "(") parens += 1;
        else if (ch === ")" && parens > 0) parens -= 1;
        else if (ch === "," && parens === 0) break;
        i += 1;
      }
      descriptor = trimmed.slice(descStart, i).trim();
    }
    if (i < len && trimmed[i] === ",") i += 1;
    if (!url) continue;
    entries.push({ url, descriptor, ...parseDescriptor(descriptor) });
  }
  return entries;
}

/**
 * Parses a W3C srcset value into candidate URLs. Split boundaries preserve
 * descriptor lists while keeping comma-containing transformation URLs intact.
 */
export function parseSrcsetCandidates(srcset: string): string[] {
  return parseSrcsetEntries(srcset).map((entry) => entry.url);
}

/** Selects the highest-resolution responsive candidate when no `currentSrc` is chosen. */
export function pickBestSrcsetEntry(entries: readonly SrcsetEntry[]): SrcsetEntry | null {
  if (entries.length === 0) return null;
  let best = entries[0] ?? null;
  let bestScore = best ? (best.width ?? (best.density ? best.density * 1000 : 0)) : -1;
  for (const entry of entries.slice(1)) {
    const score = entry.width ?? (entry.density ? entry.density * 1000 : 0);
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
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
 * verification are not. Images omitted by a limit keep a result partial.
 */
export function classifyImageOutcome(
  discovered: number,
  verified: number,
  limited = 0,
): ScrapeImageOutcome {
  if (discovered === 0) return "empty";
  if (verified === 0) return "all-failed";
  if (verified < discovered || limited > 0) return "partial";
  return "complete";
}

/** Counts durable image rows against the relevant candidate set. */
export function imageResultCounts(
  rows: readonly ImageResultCountInput[],
  candidates: readonly { url: string }[],
): ImageResultCounts {
  const discoveredImages = new Set([...rows, ...candidates].map((image) => image.url)).size;
  const uniqueCandidates = new Set(candidates.map((image) => image.url)).size;
  const savedArtifactIds = rows.flatMap((image) =>
    image.status === "completed" && image.artifactId !== null ? [image.artifactId] : [],
  );
  const failedResources = rows.filter((image) => image.status === "failed").length;
  const processedImages = savedArtifactIds.length + failedResources;
  return {
    discoveredImages,
    processedImages,
    savedImages: savedArtifactIds.length,
    failedResources,
    pendingImages: Math.max(0, discoveredImages - processedImages),
    duplicateCandidates: candidates.length - uniqueCandidates,
    duplicateAssets: savedArtifactIds.length - new Set(savedArtifactIds).size,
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
