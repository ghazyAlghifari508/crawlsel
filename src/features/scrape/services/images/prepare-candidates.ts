import type { CapturedResources } from "~/features/scrape/services/capture/resources";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type DiscoveredImage,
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

export interface PreparedImageCandidates {
  /** Normalized HTTP(S) candidates for `imageResultCounts` and retrieval. */
  baseCandidates: RenderedImage[];
  /** Deduplicated candidates (HTTP(S) + canonicalized data URLs) in discovery order. */
  images: DiscoveredImage[];
  /** Decoded data URL payloads keyed by canonical URL; deleted as processed to free memory. */
  dataPayloads: Map<string, ParsedImageDataUrl>;
  /** Accurate count of candidates rejected/skipped before retrieval. */
  skipped: ImageSkipCounts;
}

function incrementSkip(counts: ImageSkipCounts, key: keyof ImageSkipCounts): void {
  counts[key] = (counts[key] ?? 0) + 1;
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
 * evidence while respecting `SCRAPE_LIMITS.imageCandidates`.
 */
export function prepareImageCandidates(input: {
  rawImages: readonly RenderedImage[];
  finalUrl: string;
  classify: boolean;
  initialSkipped?: ImageSkipCounts;
  imageResources?: CapturedResources;
}): PreparedImageCandidates {
  const skipped = mergeImageSkipCounts(undefined, input.initialSkipped);
  const httpCandidates: RenderedImage[] = [];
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
    httpCandidates.push({ ...candidate, url: normalizedUrl });
  }

  const uniqueUrls = new Set(httpCandidates.map((candidate) => candidate.url));
  if (input.imageResources) {
    for (const [resourceUrl, asset] of input.imageResources) {
      if (asset.status < 200 || asset.status >= 300) continue;
      if (!/^image\//i.test(asset.contentType)) continue;
      const normalizedUrl = normalizeImageCandidateUrl(resourceUrl, input.finalUrl);
      if (!normalizedUrl || uniqueUrls.has(normalizedUrl)) continue;
      if (uniqueUrls.size >= SCRAPE_LIMITS.imageCandidates) break;
      uniqueUrls.add(normalizedUrl);
      httpCandidates.push({
        url: normalizedUrl,
        source: "network",
        alt: null,
        width: null,
        height: null,
      });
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
  };
}
