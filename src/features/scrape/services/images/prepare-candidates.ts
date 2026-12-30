import { type CapturedResources, resourceKey } from "~/features/scrape/services/capture/resources";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type DiscoveredImage,
  type ImageExclusionCounts,
  type ImageExclusionReason,
  type ImageSkipCounts,
  mergeImageSkipCounts,
  normalizeImageCandidates,
  normalizeImageCandidateUrl,
  type RenderedImage,
} from "~/features/scrape/utils/images/candidates";
import {
  isDataUrl,
  type ParsedImageDataUrl,
  parseImageDataUrl,
} from "~/features/scrape/utils/images/data-url";
import { isTrackingResource, NETWORK_IMAGE_SOURCE } from "~/features/scrape/utils/images/tracking";
import type { FetchedAsset } from "~/lib/fetch-html";
import { readImageDimensions } from "./image-dimensions";
import { detectImageSignature } from "./image-signature";

/** Internal record of an excluded candidate, without its path or parameters. */
export interface ExcludedImageCandidate {
  host: string;
  reason: ImageExclusionReason;
}

export interface PreparedImageCandidates {
  /** Normalized HTTP(S) candidates for `imageResultCounts` and retrieval. */
  baseCandidates: RenderedImage[];
  /** Deduplicated candidates (HTTP(S) + canonicalized data URLs) in discovery order. */
  images: DiscoveredImage[];
  /** Decoded data URL payloads keyed by canonical URL; deleted as processed to free memory. */
  dataPayloads: Map<string, ParsedImageDataUrl>;
  /** Accurate count of candidates rejected/skipped before retrieval. */
  skipped: ImageSkipCounts;
  /** Candidates confirmed not to be image assets of the page. */
  excluded: ExcludedImageCandidate[];
}

function incrementSkip(counts: ImageSkipCounts, key: keyof ImageSkipCounts): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

/**
 * Decides from already captured evidence whether a candidate is an image asset
 * of the page. No request is made. A response the document never referenced and
 * that carries no image bytes is unrelated traffic; when the document does
 * reference it, the same response stays a candidate and fails validation.
 */
function exclusionReason(
  candidate: { url: string; width: number | null; height: number | null; declaredPixel?: boolean },
  sources: readonly string[],
  asset: FetchedAsset | undefined,
): ImageExclusionReason | null {
  const signature = asset ? detectImageSignature(asset.body) : null;
  const measured = asset && signature ? readImageDimensions(asset.body, signature.mimeType) : null;
  const tracking = isTrackingResource({
    urls: asset ? [candidate.url, asset.finalUrl] : [candidate.url],
    sources,
    width: measured?.width ?? candidate.width,
    height: measured?.height ?? candidate.height,
    ...(candidate.declaredPixel ? { declaredPixel: true } : {}),
  });
  if (tracking) return "tracking-resource";
  const networkOnly = sources.every((source) => source === NETWORK_IMAGE_SOURCE);
  return networkOnly && !signature ? "non-image-response" : null;
}

function addDataCandidate(
  imagesMap: Map<string, DiscoveredImage>,
  dataPayloads: Map<string, ParsedImageDataUrl>,
  baseCandidates: RenderedImage[],
  skipped: ImageSkipCounts,
  candidate: RenderedImage,
  classify: boolean,
): void {
  const parsed = parseImageDataUrl(candidate.url, SCRAPE_LIMITS.imageDataUrlMaxBytes);
  if (!parsed) {
    incrementSkip(skipped, "data-url-invalid");
    return;
  }
  const url = parsed.canonicalUrl;
  baseCandidates.push({ ...candidate, url });
  if (!dataPayloads.has(url)) dataPayloads.set(url, parsed);

  const existing = imagesMap.get(url);
  const sources = [...new Set([...(existing?.evidence.sources ?? []), candidate.source])];
  const alt = existing?.evidence.alt ?? candidate.alt;
  const isIcon = classify && sources.includes("icon");
  const isLogo = classify && !!alt && /\blogo\b/i.test(alt);
  imagesMap.set(url, {
    url,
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

/**
 * Normalizes DOM-discovered candidates, decodes bounded `data:image/*` URLs,
 * and appends unseen successful network image responses as supplementary
 * evidence while respecting `SCRAPE_LIMITS.imageCandidates`. Confirmed
 * tracking and non-image resources are excluded here, before robots lookups
 * and retrieval, and their captured bytes are released.
 */
export function prepareImageCandidates(input: {
  rawImages: readonly RenderedImage[];
  finalUrl: string;
  classify: boolean;
  initialSkipped?: ImageSkipCounts;
  imageResources?: CapturedResources;
}): PreparedImageCandidates {
  const skipped = mergeImageSkipCounts(undefined, input.initialSkipped);
  const documentCandidates: RenderedImage[] = [];
  const dataCandidates: RenderedImage[] = [];

  for (const candidate of input.rawImages) {
    if (isDataUrl(candidate.url)) {
      dataCandidates.push(candidate);
      continue;
    }
    const normalizedUrl = normalizeImageCandidateUrl(candidate.url, input.finalUrl);
    if (!normalizedUrl) {
      incrementSkip(skipped, "disallowed-url");
      continue;
    }
    documentCandidates.push({ ...candidate, url: normalizedUrl });
  }

  const excluded = new Map<string, ExcludedImageCandidate>();
  const exclude = (url: string, reason: ImageExclusionReason) => {
    excluded.set(url, { host: new URL(url).hostname, reason });
    input.imageResources?.delete(resourceKey(url));
  };
  const declaredPixelUrls = new Set(
    documentCandidates.flatMap((candidate) => (candidate.declaredPixel ? [candidate.url] : [])),
  );
  const documentUrls = new Set(documentCandidates.map((candidate) => candidate.url));
  for (const image of normalizeImageCandidates(documentCandidates, false)) {
    const asset = input.imageResources?.get(resourceKey(image.url));
    const reason = exclusionReason(
      { ...image, declaredPixel: declaredPixelUrls.has(image.url) },
      image.evidence.sources,
      asset,
    );
    if (reason) exclude(image.url, reason);
  }
  const httpCandidates = documentCandidates.filter((candidate) => !excluded.has(candidate.url));

  const uniqueUrls = new Set(httpCandidates.map((candidate) => candidate.url));
  for (const [resourceUrl, asset] of [...(input.imageResources ?? [])]) {
    if (asset.status < 200 || asset.status >= 300) continue;
    const url = normalizeImageCandidateUrl(resourceUrl, input.finalUrl);
    if (!url || documentUrls.has(url)) continue;
    const candidate = { url, alt: null, width: null, height: null, source: NETWORK_IMAGE_SOURCE };
    const reason = exclusionReason(candidate, [NETWORK_IMAGE_SOURCE], asset);
    if (reason) {
      exclude(url, reason);
      continue;
    }
    if (!/^image\//i.test(asset.contentType)) continue;
    if (uniqueUrls.size >= SCRAPE_LIMITS.imageCandidates) {
      incrementSkip(skipped, "candidate-limit");
    } else {
      uniqueUrls.add(url);
      httpCandidates.push(candidate);
    }
  }

  const httpImages = normalizeImageCandidates(httpCandidates, input.classify);
  const imagesMap = new Map<string, DiscoveredImage>(httpImages.map((img) => [img.url, img]));
  const baseCandidates: RenderedImage[] = [...httpCandidates];
  const dataPayloads = new Map<string, ParsedImageDataUrl>();

  for (const candidate of dataCandidates) {
    addDataCandidate(imagesMap, dataPayloads, baseCandidates, skipped, candidate, input.classify);
  }

  return {
    baseCandidates,
    images: [...imagesMap.values()],
    dataPayloads,
    skipped,
    excluded: [...excluded.values()],
  };
}

/** Tallies excluded candidates by reason for the persisted job metadata. */
export function countExclusions(excluded: readonly ExcludedImageCandidate[]): ImageExclusionCounts {
  const counts: ImageExclusionCounts = {};
  for (const { reason } of excluded) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}
