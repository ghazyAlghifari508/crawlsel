import type { Browser } from "playwright";
import type { ScrapeMetadata } from "~/db/schema";
import type {
  CaptureSessionOptions,
  CaptureSessionResult,
} from "~/features/scrape/services/capture/session";
import { capturePage } from "~/features/scrape/services/capture/session";
import type { ExtractionHandler } from "~/features/scrape/services/jobs/handlers";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { parseScrapeRequest, type ScrapeRequest } from "~/features/scrape/types/request";
import {
  classifyImageOutcome,
  imageResultCounts,
  limitedImageCount,
  totalSkippedCount,
} from "~/features/scrape/utils/images/candidates";
import { classifyImageFailures } from "~/features/scrape/utils/images/failures";
import { ExtractionError, isRetryableExtractionErrorCode } from "~/lib/errors";
import { fetchAsset as defaultFetchAsset } from "~/lib/fetch-html";
import { loadImageResultRows } from "./persistence";
import { countExclusions, prepareImageCandidates } from "./prepare-candidates";
import { processImageQueue } from "./process-queue";
import type { ImageAssetFetcher } from "./retrieval";
import { createSitePolicy } from "./site-policy";

export interface ImagesExtractionDependencies {
  /** Test seam: delegates to the shared guarded capture session. */
  capture?: (browser: Browser, options: CaptureSessionOptions) => Promise<CaptureSessionResult>;
  /** Test seam for the guarded HTTP transport and robots loader. */
  fetchAsset?: ImageAssetFetcher;
  /** Test seam for the per-origin robots policy. */
  createPolicy?: (signal: AbortSignal | undefined) => (target: string) => Promise<boolean>;
  /** Optional bounded concurrency override for image retrieval. */
  downloadConcurrency?: number;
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

function leaseLostError(): ExtractionError {
  return new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
    failureReason: "lease-lost",
  });
}

function sanitizedErrorDiagnostic(error: unknown): {
  errorCode: string;
  failureReason: string;
  retryable: boolean;
} {
  if (error instanceof ExtractionError) {
    return {
      errorCode: error.code,
      failureReason: error.failureReason,
      retryable: isRetryableExtractionErrorCode(error.code),
    };
  }
  return { errorCode: "UNEXPECTED_ERROR", failureReason: "unknown", retryable: false };
}

/**
 * Scrape Images handler: discovers candidates from the rendered page through
 * the shared guarded capture session, delegates bounded retrieval and fenced
 * persistence to `processImageQueue`, and preserves usable partial results.
 */
export function createImagesExtractionHandler(
  deps: ImagesExtractionDependencies = {},
): ExtractionHandler {
  const capture = deps.capture ?? capturePage;
  const assetFetcher = deps.fetchAsset ?? defaultFetchAsset;
  const concurrency = Math.max(
    1,
    Math.min(
      deps.downloadConcurrency ?? SCRAPE_LIMITS.imageDownloadConcurrency,
      SCRAPE_LIMITS.imageDownloadConcurrency,
    ),
  );

  return async (context) => {
    const request = parseImagesRequest(context.scrape.request);
    const { db, scrape, claim, signal, updater, artifacts: store, deadlineAt, log } = context;
    abortCheck(signal);
    await updater({
      status: "capturing",
      metadata: {
        mode: "images",
        activity: "Opening the page and discovering images",
        attempt: Math.max(1, scrape.jobAttempts),
      },
    });
    const lease = await context.acquireBrowser().catch(async (error: unknown) => {
      if (!signal.aborted) {
        log("image extraction stage failed", {
          jobId: scrape.id,
          stage: "browser-init",
          ...sanitizedErrorDiagnostic(error),
        });
      }
      throw error;
    });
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
        const diag = sanitizedErrorDiagnostic(error);
        const discoveryFailed = diag.failureReason === "image-discovery";
        log("image extraction stage failed", {
          jobId: scrape.id,
          provider: lease.provider,
          stage: discoveryFailed ? "image-discovery" : diag.failureReason,
          ...diag,
        });
        await updater({
          metadata: {
            mode: "images",
            imageDiscovery: discoveryFailed ? "discovery-failed" : "capture-failed",
          },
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
        { failureReason: "image-discovery" },
      );
    }

    const prepared = prepareImageCandidates({
      rawImages: captured.images,
      finalUrl: captured.finalUrl,
      classify: request.settings.classifyType,
      initialSkipped: captured.imageDiscoverySkipped,
      imageResources: captured.imageResources,
    });
    const exclusionReasons = countExclusions(prepared.excluded);
    if (prepared.excluded.length > 0) {
      log("image candidates excluded", {
        jobId: scrape.id,
        ...exclusionReasons,
        hosts: [...new Set(prepared.excluded.map(({ host }) => host))],
      });
    }
    const initialRows = await loadImageResultRows(db, {
      userId: scrape.userId,
      scrapeId: scrape.id,
    });
    const results = new Map(initialRows.map((row) => [row.url, row]));
    const savedUrls = new Set(
      initialRows.filter((row) => row.artifactId !== null).map((row) => row.url),
    );
    const initialCounts = imageResultCounts([...results.values()], prepared.baseCandidates);
    const initialSkippedTotal = totalSkippedCount(prepared.skipped);
    const now = new Date().toISOString();
    await updater({
      status: "extracting",
      metadata: {
        mode: "images",
        imageDiscovery: prepared.images.length > 0 ? "found" : "none",
        finalUrl: captured.finalUrl,
        capturedAt: now,
        viewport: captured.viewport,
        responseReceived: captured.httpStatus > 0,
        ...(captured.httpStatus > 0 ? { httpStatus: captured.httpStatus } : {}),
        resourceLoadTimedOut: captured.resourceLoadTimedOut,
        assetFetchFailures: captured.stats.assetFailures,
        skippedCandidates: initialSkippedTotal,
        ...(initialSkippedTotal > 0 ? { imageSkipReasons: prepared.skipped } : {}),
        excludedCandidates: prepared.excluded.length,
        ...(prepared.excluded.length > 0 ? { imageExclusionReasons: exclusionReasons } : {}),
        ...initialCounts,
        activity:
          prepared.images.length > 0
            ? `Retrieving and validating ${prepared.images.length} image resources`
            : "No images were discovered on the page",
        activityStartedAt: now,
      },
    });

    const queueOutcome = await processImageQueue({
      db,
      store,
      claim,
      signal,
      updater,
      pageUrl: captured.finalUrl,
      images: prepared.images,
      baseCandidates: prepared.baseCandidates,
      results,
      savedUrls,
      skipCounts: prepared.skipped,
      dataPayloads: prepared.dataPayloads,
      capturedResources: captured.imageResources,
      policy,
      assetFetcher,
      concurrency,
      measureResolution: request.settings.measureResolution,
      deadlineAt,
    });

    const finalRows = [...results.values()];
    const finalCounts = imageResultCounts(finalRows, prepared.baseCandidates);
    const limitedImages = limitedImageCount(queueOutcome.skipCounts);
    const imageOutcome = classifyImageOutcome(
      finalCounts.discoveredImages,
      finalCounts.savedImages,
      limitedImages,
    );
    const skippedTotal = totalSkippedCount(queueOutcome.skipCounts);
    const finalMetadata: Partial<ScrapeMetadata> = {
      mode: "images",
      imageOutcome,
      ...finalCounts,
      limitedImages,
      skippedCandidates: skippedTotal,
      ...(skippedTotal > 0 ? { imageSkipReasons: queueOutcome.skipCounts } : {}),
      ...(queueOutcome.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: queueOutcome.retryAfterSeconds }),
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
      log("image extraction stage failed", {
        jobId: scrape.id,
        provider: lease.provider,
        stage: "all-resources-failed",
        errorCode: classification.code,
        failedCount: classification.failedCount,
        retryable: isRetryableExtractionErrorCode(classification.code),
      });
      throw new ExtractionError(
        classification.code,
        `All ${finalCounts.failedResources} discovered image resources failed. Failure evidence is recorded per resource.`,
        {
          ...(queueOutcome.retryAfterSeconds === undefined
            ? {}
            : { retryAfterSeconds: queueOutcome.retryAfterSeconds }),
          ...(classification.httpStatus === undefined
            ? {}
            : { httpStatus: classification.httpStatus }),
        },
      );
    }

    const completed = await updater.complete({
      ...finalMetadata,
      activity:
        prepared.images.length === 0
          ? "No images were found on the page"
          : "The image extraction result is ready",
    });
    if (!completed) throw leaseLostError();
  };
}

export const imagesExtractionHandler = createImagesExtractionHandler();
