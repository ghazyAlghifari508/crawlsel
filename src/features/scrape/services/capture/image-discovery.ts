import type { Page } from "playwright";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { ExtractionError } from "~/lib/errors";
import {
  type DiscoveryLimits,
  discoverImagesInPage,
  type PageImageDiscoveryResult,
} from "./image-discovery-page";

export interface CollectPageImagesOptions {
  measureResolution: boolean;
  signal?: AbortSignal;
}

const BROWSER_DISCONNECT_PATTERN =
  /target (?:page, context or browser )?has been closed|browser (?:has been )?closed|connection closed|session closed/i;

function abortCheck(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

/**
 * Bounded image discovery on the current rendered page. Returns normalized
 * candidate URLs with provenance, optional DOM natural dimensions, and counts
 * of candidates skipped during discovery. Intrinsic dimensions are read from
 * downloaded bytes instead of issuing 50 extra browser image probes.
 */
export async function collectPageImagesDetailed(
  page: Page,
  options: CollectPageImagesOptions,
): Promise<PageImageDiscoveryResult> {
  abortCheck(options.signal);
  const limits: DiscoveryLimits = {
    domScanElements: SCRAPE_LIMITS.domScanElements,
    imageCandidates: SCRAPE_LIMITS.imageCandidates,
    imageDataUrlMaxChars: Math.ceil((SCRAPE_LIMITS.imageDataUrlMaxBytes * 4) / 3) + 256,
    pseudoScanElements: 1_000,
  };
  let discovered: PageImageDiscoveryResult;
  try {
    discovered = await page.evaluate(discoverImagesInPage, {
      measure: options.measureResolution,
      limits,
    });
  } catch (error) {
    abortCheck(options.signal);
    const disconnected =
      page.isClosed() || (error instanceof Error && BROWSER_DISCONNECT_PATTERN.test(error.message));
    throw new ExtractionError(
      "CAPTURE_FAILED",
      disconnected
        ? "The browser disconnected during image discovery."
        : "Image discovery could not be completed.",
      {
        cause: error,
        failureReason: disconnected ? "browser-disconnect" : "image-discovery",
      },
    );
  }
  abortCheck(options.signal);
  if (!discovered || !Array.isArray(discovered.images)) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Image discovery returned an invalid candidate list.",
      { failureReason: "image-discovery" },
    );
  }
  return { images: discovered.images, skipped: discovered.skipped ?? {} };
}
