import type { Browser } from "playwright";
import type { ScrapeMetadata } from "~/db/schema";
import type {
  CaptureSessionOptions,
  CaptureSessionResult,
} from "~/features/scrape/services/capture/session";
import { capturePage } from "~/features/scrape/services/capture/session";
import type { ExtractionHandler } from "~/features/scrape/services/jobs/handlers";
import { parseScrapeRequest, type ScrapeRequest } from "~/features/scrape/types/request";
import {
  classifyImageOutcome,
  imageResultCounts,
  normalizeImageCandidates,
  normalizeImageCandidateUrl,
  type RenderedImage,
} from "~/features/scrape/utils/images/candidates";
import { classifyImageFailures } from "~/features/scrape/utils/images/failures";
import { ExtractionError } from "~/lib/errors";
import { fetchAsset as defaultFetchAsset } from "~/lib/fetch-html";
import { describeItemFailure, type ItemFailure } from "./item-failure";
import {
  type ImageResultRow,
  loadImageResultRows,
  persistFailedImage,
  persistVerifiedImage,
} from "./persistence";
import { fetchImageAsset, type ImageAssetFetcher, imageStatusError } from "./retrieval";
import { createSitePolicy } from "./site-policy";
import { validateStoredImage } from "./validate-image";

export interface ImagesExtractionDependencies {
  /** Test seam: delegates to the shared guarded capture session. */
  capture?: (browser: Browser, options: CaptureSessionOptions) => Promise<CaptureSessionResult>;
  /** Test seam for the guarded HTTP transport and robots loader. */
  fetchAsset?: ImageAssetFetcher;
  /** Test seam for the per-origin robots policy. */
  createPolicy?: (signal: AbortSignal | undefined) => (target: string) => Promise<boolean>;
}

type ImagesRequest = Extract<ScrapeRequest, { mode: "images" }>;

function parseImagesRequest(raw: unknown): ImagesRequest {
  const request = parseScrapeRequest(raw);
  if (request.mode !== "images") {
    throw new ExtractionError("INVALID_REQUEST", "The job request is not an image extraction.");
  }
  return request;
}

function abortCheck(signal: AbortSignal): void {
  if (signal.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

function isLeaseLost(error: unknown): boolean {
  return error instanceof ExtractionError && error.failureReason === "lease-lost";
}

function leaseLostError(): ExtractionError {
  return new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
    failureReason: "lease-lost",
  });
}

function normalizedCandidates(images: RenderedImage[], baseUrl: string): RenderedImage[] {
  return images.flatMap((candidate) => {
    const normalizedUrl = normalizeImageCandidateUrl(candidate.url, baseUrl);
    return normalizedUrl ? [{ ...candidate, url: normalizedUrl }] : [];
  });
}

/**
 * Scrape Images handler: discovers candidates from the rendered page through
 * the shared guarded capture session, retrieves and validates each resource
 * through the guarded transport, and stores verified bytes as owner-scoped
 * artifacts with fenced metadata writes. Individual failures are persisted
 * per row; only a fully failed run fails the job after recording evidence.
 */
export function createImagesExtractionHandler(
  deps: ImagesExtractionDependencies = {},
): ExtractionHandler {
  const capture = deps.capture ?? capturePage;
  const assetFetcher = deps.fetchAsset ?? defaultFetchAsset;

  return async (context) => {
    const request = parseImagesRequest(context.scrape.request);
    const { db, scrape, claim, signal, updater, artifacts: store } = context;
    abortCheck(signal);
    await updater({
      status: "capturing",
      metadata: {
        mode: "images",
        activity: "Opening the page and discovering images",
        attempt: Math.max(1, scrape.jobAttempts),
      },
    });
    const lease = await context.acquireBrowser();
    abortCheck(signal);

    const policy = deps.createPolicy
      ? deps.createPolicy(signal)
      : createSitePolicy(signal, assetFetcher);
    await policy(request.url);
    abortCheck(signal);

    let captured: CaptureSessionResult;
    try {
      captured = await capture(lease.browser, {
        url: request.url,
        waitMs: request.settings.waitMs,
        signal,
        collectImages: { measureResolution: request.settings.measureResolution },
      });
    } catch (error) {
      if (!signal.aborted) {
        await updater({
          metadata: { mode: "images", imageDiscovery: "capture-failed" },
        }).catch(() => undefined);
      }
      throw error;
    }
    abortCheck(signal);
    if (!Array.isArray(captured.images)) {
      await updater({ metadata: { mode: "images", imageDiscovery: "discovery-failed" } });
      throw new ExtractionError(
        "NO_ANALYZABLE_CONTENT",
        "Image discovery did not produce a candidate list.",
      );
    }

    const baseCandidates = normalizedCandidates(captured.images, captured.finalUrl);
    const images = normalizeImageCandidates(baseCandidates, request.settings.classifyType);
    const initialRows = await loadImageResultRows(db, {
      userId: scrape.userId,
      scrapeId: scrape.id,
    });
    const results = new Map<string, ImageResultRow>(initialRows.map((row) => [row.url, row]));
    const savedUrls = new Set(
      initialRows.filter((row) => row.artifactId !== null).map((row) => row.url),
    );
    const initialCounts = imageResultCounts([...results.values()], baseCandidates);
    const now = new Date().toISOString();
    await updater({
      status: "extracting",
      metadata: {
        mode: "images",
        imageDiscovery: images.length > 0 ? "found" : "none",
        finalUrl: captured.finalUrl,
        capturedAt: now,
        viewport: captured.viewport,
        responseReceived: captured.httpStatus > 0,
        ...(captured.httpStatus > 0 ? { httpStatus: captured.httpStatus } : {}),
        resourceLoadTimedOut: captured.resourceLoadTimedOut,
        assetFetchFailures: captured.stats.assetFailures,
        ...initialCounts,
        activity:
          images.length > 0
            ? `Retrieving and validating ${images.length} image resources`
            : "No images were discovered on the page",
        activityStartedAt: now,
      },
    });

    let quotaFailure: ItemFailure | undefined;
    const rateLimitedOrigins = new Map<string, number | undefined>();
    let retryAfterSeconds: number | undefined;

    for (const image of images) {
      if (savedUrls.has(image.url)) continue;
      abortCheck(signal);
      let failure: ItemFailure | null = null;
      if (quotaFailure) {
        failure = { ...quotaFailure, httpStatus: null };
      } else {
        let stage: "fetch" | "validation" | "storage" = "fetch";
        let observedStatus: number | null = null;
        try {
          const rateLimited = rateLimitedOrigins.get(new URL(image.url).origin);
          if (rateLimitedOrigins.has(new URL(image.url).origin)) {
            throw new ExtractionError(
              "WEBSITE_RATE_LIMITED",
              "The image origin is rate limiting.",
              {
                ...(rateLimited === undefined ? {} : { retryAfterSeconds: rateLimited }),
              },
            );
          }
          const asset = await fetchImageAsset(image.url, {
            signal,
            allowUrl: policy,
            fetcher: assetFetcher,
          });
          abortCheck(signal);
          observedStatus = asset.status;
          const statusError = imageStatusError(asset);
          if (statusError) throw statusError;
          stage = "validation";
          const verified = validateStoredImage(asset.body, asset.contentType);
          stage = "storage";
          const row = await persistVerifiedImage(db, store, {
            claim,
            image,
            pageUrl: captured.finalUrl,
            asset: {
              body: asset.body,
              contentType: asset.contentType,
              status: asset.status,
              mimeType: verified.mimeType,
              sha256: verified.sha256,
            },
          });
          results.set(image.url, row);
          savedUrls.add(image.url);
        } catch (error) {
          if (signal.aborted) {
            throw error instanceof ExtractionError ? error : new ExtractionError("JOB_TIMEOUT");
          }
          if (isLeaseLost(error)) throw error;
          failure = describeItemFailure(error, stage, observedStatus);
          if (failure.retryAfterSeconds !== undefined) {
            retryAfterSeconds = Math.max(retryAfterSeconds ?? 0, failure.retryAfterSeconds);
          }
          if (failure.rateLimitOrigin) {
            rateLimitedOrigins.set(new URL(image.url).origin, failure.retryAfterSeconds);
          }
          if (failure.stopFurtherFetch) {
            quotaFailure = {
              failureCode: failure.failureCode,
              httpStatus: null,
              message: failure.message,
              ...(failure.retryAfterSeconds === undefined
                ? {}
                : { retryAfterSeconds: failure.retryAfterSeconds }),
            };
          }
        }
      }

      if (failure) {
        try {
          const row = await persistFailedImage(db, {
            claim,
            image,
            pageUrl: captured.finalUrl,
            failureCode: failure.failureCode,
            httpStatus: failure.httpStatus,
            error: failure.message,
          });
          results.set(image.url, row);
        } catch (persistError) {
          if (signal.aborted) {
            throw persistError instanceof ExtractionError
              ? persistError
              : new ExtractionError("JOB_TIMEOUT");
          }
          if (isLeaseLost(persistError)) throw persistError;
          results.set(image.url, {
            url: image.url,
            artifactId: null,
            failureCode: failure.failureCode,
            httpStatus: failure.httpStatus,
            status: "failed",
          });
        }
      }

      const counts = imageResultCounts([...results.values()], baseCandidates);
      await updater({
        metadata: {
          mode: "images",
          ...counts,
          activity: `Processed ${counts.processedImages} of ${counts.discoveredImages} discovered images`,
          activityStartedAt: new Date().toISOString(),
        },
      });
      abortCheck(signal);
    }

    const finalRows = [...results.values()];
    const finalCounts = imageResultCounts(finalRows, baseCandidates);
    const imageOutcome = classifyImageOutcome(
      finalCounts.discoveredImages,
      finalCounts.savedImages,
    );
    const finalMetadata: Partial<ScrapeMetadata> = {
      mode: "images",
      imageOutcome,
      ...finalCounts,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    };
    if (imageOutcome === "all-failed") {
      await updater({
        metadata: {
          ...finalMetadata,
          activity: "All discovered image resources failed",
          activityStartedAt: new Date().toISOString(),
        },
      });
      const classification = classifyImageFailures(
        finalRows
          .filter((row) => !row.artifactId)
          .map((row) => ({
            code:
              row.failureCode === "STORAGE_FAILED" || row.failureCode?.endsWith("STORAGE_QUOTA")
                ? "STORAGE_FAILED"
                : row.failureCode,
            httpStatus: row.httpStatus,
          })),
      );
      throw new ExtractionError(
        classification.code,
        `All ${finalCounts.failedResources} discovered image resources failed. Failure evidence is recorded per resource.`,
        {
          ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
          ...(classification.httpStatus === undefined
            ? {}
            : { httpStatus: classification.httpStatus }),
        },
      );
    }

    const completed = await updater.complete({
      ...finalMetadata,
      activity:
        images.length === 0
          ? "No images were found on the page"
          : "The image extraction result is ready",
    });
    if (!completed) throw leaseLostError();
  };
}

export const imagesExtractionHandler = createImagesExtractionHandler();
