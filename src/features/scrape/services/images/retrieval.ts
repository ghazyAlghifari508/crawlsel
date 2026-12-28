import { setTimeout as wait } from "node:timers/promises";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  ExtractionError,
  extractionErrorCodeForHttpStatus,
  parseRetryAfterSeconds,
} from "~/lib/errors";
import { type FetchAssetOptions, type FetchedAsset, fetchAsset } from "~/lib/fetch-html";

// Retries only transient transport faults and 5xx answers; final 4xx answers
// from the site are never retried.
const IMAGE_FETCH_ATTEMPTS = 2;
const IMAGE_FETCH_RETRY_DELAY_MS = 400;
const IMAGE_ACCEPT_HEADER = "image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5";

export type ImageAssetFetcher = (
  rawUrl: string,
  redirects?: number,
  options?: FetchAssetOptions,
) => Promise<FetchedAsset>;

export interface ImageFetchPlan {
  attempts: number;
  retryDelayMs: number;
  retryableCodes: Readonly<Record<string, true>>;
}

const IMAGE_FETCH_PLAN: ImageFetchPlan = {
  attempts: IMAGE_FETCH_ATTEMPTS,
  retryDelayMs: IMAGE_FETCH_RETRY_DELAY_MS,
  retryableCodes: { FETCH_TIMEOUT: true },
};

export function shouldRetryImageFetch(
  attempt: number,
  status: number | null,
  errorCode: string | null,
  plan: ImageFetchPlan = IMAGE_FETCH_PLAN,
): boolean {
  if (attempt >= plan.attempts - 1) return false;
  if (status !== null) return status >= 500;
  return errorCode !== null && Object.hasOwn(plan.retryableCodes, errorCode);
}

export interface FetchImageAssetOptions {
  signal?: AbortSignal;
  allowUrl: (target: string) => Promise<boolean>;
  fetcher?: ImageAssetFetcher;
  plan?: ImageFetchPlan;
  timeoutMs?: number;
}

/**
 * Fetches one image through the shared guarded transport with bounded retries.
 * DNS pinning, redirect validation, byte caps and timeouts remain owned by
 * `fetchAsset`; `allowUrl` enforces the per-origin robots policy on every hop.
 */
export async function fetchImageAsset(
  url: string,
  options: FetchImageAssetOptions,
): Promise<FetchedAsset> {
  const plan = options.plan ?? IMAGE_FETCH_PLAN;
  const fetcher = options.fetcher ?? fetchAsset;
  const timeoutMs = Math.min(
    Math.max(options.timeoutMs ?? SCRAPE_LIMITS.imageFetchTimeoutMs, 1_000),
    SCRAPE_LIMITS.imageFetchTimeoutMs,
  );
  let lastError: unknown;
  for (let attempt = 0; attempt < plan.attempts; attempt += 1) {
    if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    if (attempt > 0) {
      try {
        await wait(plan.retryDelayMs * attempt, undefined, {
          ...(options.signal ? { signal: options.signal } : {}),
        });
      } catch {
        throw new ExtractionError("JOB_TIMEOUT");
      }
    }
    try {
      const asset = await fetcher(url, 0, {
        ...(options.signal ? { signal: options.signal } : {}),
        allowUrl: options.allowUrl,
        accept: IMAGE_ACCEPT_HEADER,
        timeoutMs,
      });
      if (shouldRetryImageFetch(attempt, asset.status, null, plan)) continue;
      return asset;
    } catch (error) {
      if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
      lastError = error;
      const code = error instanceof ExtractionError ? error.code : "UNEXPECTED_ERROR";
      if (!shouldRetryImageFetch(attempt, null, code, plan)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Image retrieval failed.");
}

export function imageStatusError(asset: FetchedAsset): ExtractionError | null {
  if (asset.status >= 200 && asset.status < 300) return null;
  const retryAfterSeconds = parseRetryAfterSeconds(asset.retryAfter);
  return new ExtractionError(
    extractionErrorCodeForHttpStatus(asset.status),
    `Image request returned HTTP ${asset.status}.`,
    {
      httpStatus: asset.status,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    },
  );
}
