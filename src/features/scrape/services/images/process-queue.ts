import type { Database } from "~/db/index.server";
import type { CapturedResources } from "~/features/scrape/services/capture/resources";
import { resourceKey } from "~/features/scrape/services/capture/resources";
import type { ScrapeJobClaim } from "~/features/scrape/services/jobs/lease";
import type { ScrapeJobUpdater } from "~/features/scrape/services/jobs/update";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type DiscoveredImage,
  type ImageSkipCounts,
  imageResultCounts,
  mergeImageSkipCounts,
  type RenderedImage,
  totalSkippedCount,
} from "~/features/scrape/utils/images/candidates";
import type { ParsedImageDataUrl } from "~/features/scrape/utils/images/data-url";
import { ExtractionError } from "~/lib/errors";
import type { FetchedAsset } from "~/lib/fetch-html";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import { readImageDimensions } from "./image-dimensions";
import { describeItemFailure, type ItemFailure } from "./item-failure";
import { type ImageResultRow, persistFailedImage, persistVerifiedImage } from "./persistence";
import { fetchImageAsset, type ImageAssetFetcher, imageStatusError } from "./retrieval";
import { validateStoredImage } from "./validate-image";

const DEADLINE_SAFETY_MARGIN_MS = 5_000;

export interface ProcessImageQueueInput {
  db: Database;
  store: ArtifactStore;
  claim: ScrapeJobClaim;
  signal: AbortSignal;
  updater: ScrapeJobUpdater;
  pageUrl: string;
  images: readonly DiscoveredImage[];
  baseCandidates: readonly RenderedImage[];
  results: Map<string, ImageResultRow>;
  savedUrls: Set<string>;
  skipCounts: ImageSkipCounts;
  dataPayloads: Map<string, ParsedImageDataUrl>;
  capturedResources?: CapturedResources;
  policy: (target: string) => Promise<boolean>;
  assetFetcher: ImageAssetFetcher;
  concurrency: number;
  measureResolution: boolean;
  deadlineAt?: number;
}

export interface ProcessImageQueueOutput {
  skipCounts: ImageSkipCounts;
  retryAfterSeconds?: number;
}

function abortCheck(signal: AbortSignal): void {
  if (signal.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

function isLeaseLost(error: unknown): boolean {
  return error instanceof ExtractionError && error.failureReason === "lease-lost";
}

function safeOriginOf(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

function remainingImageTimeoutMs(deadlineAt: number | undefined): number {
  if (deadlineAt === undefined) return SCRAPE_LIMITS.imageFetchTimeoutMs;
  const remaining = deadlineAt - Date.now() - DEADLINE_SAFETY_MARGIN_MS;
  return Math.max(1_000, Math.min(SCRAPE_LIMITS.imageFetchTimeoutMs, remaining));
}

function isNearDeadline(deadlineAt: number | undefined): boolean {
  return deadlineAt !== undefined && Date.now() >= deadlineAt - DEADLINE_SAFETY_MARGIN_MS;
}

/**
 * Processes pending image candidates with bounded concurrency, reusing
 * already-captured browser bytes (still gated by robots policy and signature
 * validation), serializing progress updates, and preserving partial results
 * when the worker deadline nears after at least one image is persisted.
 */
export async function processImageQueue(
  input: ProcessImageQueueInput,
): Promise<ProcessImageQueueOutput> {
  const {
    db,
    store,
    claim,
    signal,
    updater,
    pageUrl,
    baseCandidates,
    results,
    savedUrls,
    dataPayloads,
    capturedResources,
    policy,
    assetFetcher,
    concurrency,
    measureResolution,
    deadlineAt,
  } = input;

  const pendingQueue = input.images.filter((image) => !savedUrls.has(image.url));
  const shared = {
    nextIndex: 0,
    skipCounts: input.skipCounts,
    quotaFailure: undefined as ItemFailure | undefined,
    retryAfterSeconds: undefined as number | undefined,
    fatalError: null as unknown,
  };
  const rateLimitedOrigins = new Map<string, number | undefined>();
  const shaLocks = new Map<string, Promise<void>>();
  let progressChain: Promise<void> = Promise.resolve();

  const withShaLock = async <T>(sha256: string, task: () => Promise<T>): Promise<T> => {
    const previous = shaLocks.get(sha256) ?? Promise.resolve();
    let release = () => {};
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    shaLocks.set(sha256, tail);
    await previous;
    try {
      return await task();
    } finally {
      release();
      if (shaLocks.get(sha256) === tail) shaLocks.delete(sha256);
    }
  };

  const enqueueProgressUpdate = () => {
    progressChain = progressChain.then(async () => {
      if (shared.fatalError || signal.aborted) return;
      const counts = imageResultCounts([...results.values()], baseCandidates);
      const skippedTotal = totalSkippedCount(shared.skipCounts);
      await updater({
        metadata: {
          mode: "images",
          ...counts,
          skippedCandidates: skippedTotal,
          ...(skippedTotal > 0 ? { imageSkipReasons: shared.skipCounts } : {}),
          activity: `Processed ${counts.processedImages} of ${counts.discoveredImages} discovered images`,
          activityStartedAt: new Date().toISOString(),
        },
      });
    });
    return progressChain;
  };

  const resolveAsset = async (image: DiscoveredImage): Promise<FetchedAsset> => {
    const dataPayload = dataPayloads.get(image.url);
    if (dataPayload) {
      dataPayloads.delete(image.url);
      return {
        body: dataPayload.body,
        contentType: dataPayload.mimeType,
        status: 200,
        finalUrl: image.url,
      };
    }
    const origin = safeOriginOf(image.url);
    if (origin && rateLimitedOrigins.has(origin)) {
      const rateLimited = rateLimitedOrigins.get(origin);
      throw new ExtractionError("WEBSITE_RATE_LIMITED", "The image origin is rate limiting.", {
        ...(rateLimited === undefined ? {} : { retryAfterSeconds: rateLimited }),
      });
    }
    const key = resourceKey(image.url);
    const cached = capturedResources?.get(key);
    if (cached) {
      capturedResources?.delete(key);
      // Enforce robots policy on reused browser bytes (initial and final hop).
      await policy(image.url);
      if (cached.finalUrl && cached.finalUrl !== image.url) {
        await policy(cached.finalUrl);
      }
      return cached;
    }
    return fetchImageAsset(image.url, {
      signal,
      allowUrl: policy,
      fetcher: assetFetcher,
      timeoutMs: remainingImageTimeoutMs(deadlineAt),
    });
  };

  const persistFailure = async (image: DiscoveredImage, failure: ItemFailure): Promise<void> => {
    try {
      const row = await persistFailedImage(db, {
        claim,
        image,
        pageUrl,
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
  };

  const getQuotaFailure = (): ItemFailure | undefined => shared.quotaFailure;

  const processOne = async (image: DiscoveredImage): Promise<void> => {
    let failure: ItemFailure | null = null;
    const activeQuota = getQuotaFailure();
    if (activeQuota) {
      failure = { ...activeQuota, httpStatus: null };
    } else {
      let stage: "fetch" | "validation" | "storage" = "fetch";
      let observedStatus: number | null = null;
      try {
        const asset = await resolveAsset(image);
        abortCheck(signal);
        observedStatus = asset.status;
        const statusError = imageStatusError(asset);
        if (statusError) throw statusError;
        stage = "validation";
        const verified = validateStoredImage(asset.body, asset.contentType);
        const dimensions = measureResolution
          ? readImageDimensions(asset.body, verified.mimeType)
          : null;
        const quotaAfterFetch = getQuotaFailure();
        if (quotaAfterFetch) {
          failure = { ...quotaAfterFetch, httpStatus: null };
        } else {
          stage = "storage";
          const row = await withShaLock(verified.sha256, () => {
            const lockedQuota = getQuotaFailure();
            if (lockedQuota) {
              throw new ExtractionError("STORAGE_FAILED", lockedQuota.message);
            }
            return persistVerifiedImage(db, store, {
              claim,
              image,
              pageUrl,
              asset: {
                body: asset.body,
                contentType: asset.contentType,
                status: asset.status,
                mimeType: verified.mimeType,
                sha256: verified.sha256,
                width: measureResolution ? (dimensions?.width ?? image.width) : null,
                height: measureResolution ? (dimensions?.height ?? image.height) : null,
              },
            });
          });
          results.set(image.url, row);
          savedUrls.add(image.url);
        }
      } catch (error) {
        if (signal.aborted) {
          throw error instanceof ExtractionError ? error : new ExtractionError("JOB_TIMEOUT");
        }
        if (isLeaseLost(error)) throw error;
        failure = describeItemFailure(error, stage, observedStatus);
        if (failure.retryAfterSeconds !== undefined) {
          shared.retryAfterSeconds = Math.max(
            shared.retryAfterSeconds ?? 0,
            failure.retryAfterSeconds,
          );
        }
        const origin = safeOriginOf(image.url);
        if (failure.rateLimitOrigin && origin) {
          rateLimitedOrigins.set(origin, failure.retryAfterSeconds);
        }
        if (failure.stopFurtherFetch) {
          shared.quotaFailure = {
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
    if (failure) await persistFailure(image, failure);
    await enqueueProgressUpdate();
  };

  const worker = async (): Promise<void> => {
    while (!shared.fatalError) {
      if (signal.aborted) {
        shared.fatalError = new ExtractionError("JOB_TIMEOUT");
        return;
      }
      const index = shared.nextIndex;
      if (index >= pendingQueue.length) return;
      const image = pendingQueue[index];
      if (!image) return;
      if (isNearDeadline(deadlineAt) && savedUrls.size > 0) {
        shared.nextIndex = pendingQueue.length;
        shared.skipCounts = mergeImageSkipCounts(shared.skipCounts, {
          deadline: pendingQueue.length - index,
        });
        return;
      }
      shared.nextIndex += 1;
      try {
        await processOne(image);
      } catch (error) {
        shared.fatalError ??= error;
        return;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, pendingQueue.length) }, () => worker()),
  );
  await progressChain.catch((error: unknown) => {
    shared.fatalError ??= error;
  });
  capturedResources?.clear();
  dataPayloads.clear();
  if (shared.fatalError) throw shared.fatalError;
  abortCheck(signal);
  return {
    skipCounts: shared.skipCounts,
    ...(shared.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: shared.retryAfterSeconds }),
  };
}
