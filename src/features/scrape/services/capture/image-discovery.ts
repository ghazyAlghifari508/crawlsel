import type { Page } from "playwright";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import type { RenderedImage } from "~/features/scrape/utils/images/candidates";
import { ExtractionError } from "~/lib/errors";

export interface CollectPageImagesOptions {
  measureResolution: boolean;
  signal?: AbortSignal;
}

interface DiscoveryLimits {
  domScanElements: number;
  imageCandidates: number;
  imageMeasurementCount: number;
  imageMeasurementTimeoutMs: number;
}

function abortCheck(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ExtractionError("JOB_TIMEOUT");
  }
}

/**
 * Runs inside the rendered page. Kept self-contained because Playwright
 * serializes the function source; it must not close over module scope.
 *
 * Discovers image elements, responsive and lazy sources, computed CSS
 * background references and icon links with a bounded DOM scan and bounded
 * unique candidate count. Resolution probes run only when requested.
 */
function discoverImagesInPage(input: {
  measure: boolean;
  limits: DiscoveryLimits;
}): RenderedImage[] {
  const { measure, limits } = input;
  const result: RenderedImage[] = [];
  const seen = new Set<string>();
  const uniqueUrls = new Set<string>();

  const add = (
    raw: string,
    source: string,
    alt: string | null = null,
    width: number | null = null,
    height: number | null = null,
  ) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#") || /^%23/i.test(trimmed)) return;
    try {
      const url = new URL(trimmed, document.baseURI);
      const lastSegment = url.pathname.split("/").pop() ?? "";
      if (/^%23/i.test(lastSegment)) return;
      url.hash = "";
      if (
        (url.protocol !== "http:" && url.protocol !== "https:") ||
        url.username ||
        url.password ||
        (uniqueUrls.size >= limits.imageCandidates && !uniqueUrls.has(url.href)) ||
        seen.has(`${url.href}:${source}`)
      ) {
        return;
      }
      uniqueUrls.add(url.href);
      seen.add(`${url.href}:${source}`);
      result.push({ url: url.href, source, alt, width, height });
    } catch {
      return;
    }
  };

  for (const element of [...document.querySelectorAll("*")].slice(0, limits.domScanElements)) {
    if (element instanceof HTMLImageElement) {
      const alt = element.alt ? element.alt.slice(0, 500) : null;
      const primarySrc = element.currentSrc || element.getAttribute("src") || "";
      if (primarySrc) {
        add(
          primarySrc,
          "img",
          alt,
          measure && element.naturalWidth ? element.naturalWidth : null,
          measure && element.naturalHeight ? element.naturalHeight : null,
        );
      }
      for (const attr of ["data-src", "data-original", "data-lazy-src"]) {
        const value = element.getAttribute(attr);
        if (value) add(value, attr, alt);
      }
    }
    for (const srcsetAttr of ["srcset", "data-srcset", "data-lazy-srcset"]) {
      const rawSrcset = element.getAttribute(srcsetAttr) ?? "";
      if (!rawSrcset.trim()) continue;
      for (const match of rawSrcset.trim().split(/,\s+(?=\S)|(?<=\s\d+(?:\.\d+)?[wx])\s*,\s*/i)) {
        const value = match.trim().split(/\s+/)[0]?.replace(/,+$/, "");
        if (value) add(value, "srcset");
      }
    }
    const backgroundImage = getComputedStyle(element).backgroundImage;
    if (backgroundImage && backgroundImage !== "none") {
      for (const match of backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
        if (match[1]) add(match[1], "background");
      }
    }
    if (element instanceof HTMLLinkElement && /icon/i.test(element.rel)) {
      add(element.getAttribute("href") || "", "icon");
    }
  }
  return result;
}

/**
 * Bounded image discovery on the current rendered page. Returns normalized
 * candidate URLs with provenance and optional measured dimensions; retrieval
 * success is determined separately from discovery.
 */
export async function collectPageImages(
  page: Page,
  options: CollectPageImagesOptions,
): Promise<RenderedImage[]> {
  abortCheck(options.signal);
  const limits: DiscoveryLimits = {
    domScanElements: SCRAPE_LIMITS.domScanElements,
    imageCandidates: SCRAPE_LIMITS.imageCandidates,
    imageMeasurementCount: SCRAPE_LIMITS.imageMeasurementCount,
    imageMeasurementTimeoutMs: SCRAPE_LIMITS.imageMeasurementTimeoutMs,
  };
  let images: RenderedImage[];
  try {
    images = await page.evaluate(discoverImagesInPage, {
      measure: options.measureResolution,
      limits,
    });
  } catch (error) {
    abortCheck(options.signal);
    throw new ExtractionError("CAPTURE_FAILED", "Image discovery could not be completed.", {
      cause: error,
      failureReason: "content-capture",
    });
  }
  abortCheck(options.signal);
  if (!Array.isArray(images)) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Image discovery returned an invalid candidate list.",
      {
        failureReason: "content-capture",
      },
    );
  }
  if (!options.measureResolution) {
    return images;
  }
  const pending = images
    .filter((candidate) => candidate.width === null || candidate.height === null)
    .slice(0, limits.imageMeasurementCount);
  if (pending.length === 0) return images;
  const measured = await Promise.all(
    pending.map((image) =>
      page
        .evaluate(
          async ({ url, timeoutMs }) => {
            const { promise, resolve } = Promise.withResolvers<{
              width: number;
              height: number;
            } | null>();
            const probe = new Image();
            const timer = setTimeout(() => {
              probe.src = "";
              resolve(null);
            }, timeoutMs);
            probe.onload = () => {
              clearTimeout(timer);
              resolve(
                probe.naturalWidth && probe.naturalHeight
                  ? { width: probe.naturalWidth, height: probe.naturalHeight }
                  : null,
              );
            };
            probe.onerror = () => {
              clearTimeout(timer);
              resolve(null);
            };
            probe.src = url;
            return promise;
          },
          { url: image.url, timeoutMs: limits.imageMeasurementTimeoutMs },
        )
        .catch(() => null),
    ),
  );
  abortCheck(options.signal);
  for (const [index, dimensions] of measured.entries()) {
    const target = pending[index];
    if (dimensions && target) {
      target.width = dimensions.width;
      target.height = dimensions.height;
    }
  }
  return images;
}
