import { type ExtractionErrorCode, extractionErrorCodeForHttpStatus } from "~/lib/errors";

export type ImageFailureCategoryKey =
  | "access_restricted"
  | "connection_failed"
  | "format_unsupported"
  | "security_rejected"
  | "storage_failed"
  | "unspecified";

const CATEGORY_ORDER: readonly ImageFailureCategoryKey[] = [
  "access_restricted",
  "format_unsupported",
  "connection_failed",
  "security_rejected",
  "storage_failed",
  "unspecified",
];

const STORAGE_CODES: Record<string, true> = {
  STORAGE_FAILED: true,
  SCRAPE_STORAGE_QUOTA: true,
  OWNER_STORAGE_QUOTA: true,
  IMAGE_TOO_LARGE: true,
  ASSET_TOO_LARGE: true,
  STORED_BYTES_MISSING: true,
  STORED_BYTES_INVALID: true,
  ASSET_READ_FAILED: true,
};

const SECURITY_CODES: Record<string, true> = {
  PRIVATE_URL_BLOCKED: true,
  URL_BLOCKED: true,
  REMOTE_REDIRECT_BLOCKED: true,
  UNSAFE_SVG: true,
};

const FORMAT_CODES: Record<string, true> = {
  UNSUPPORTED_FORMAT: true,
  UNSUPPORTED_MIME: true,
  INVALID_IMAGE: true,
};

const ACCESS_CODES: Record<string, true> = {
  WEBSITE_RATE_LIMITED: true,
  RATE_LIMITED: true,
  PROXY_RATE_LIMITED: true,
  REMOTE_RATE_LIMITED: true,
  WEBSITE_ACCESS_DENIED: true,
  REMOTE_ACCESS_DENIED: true,
};

const CONNECTION_CODES: Record<string, true> = {
  NETWORK: true,
  NETWORK_FAILURE: true,
  FETCH_TIMEOUT: true,
  REMOTE_TIMEOUT: true,
  WEBSITE_NAVIGATION_TIMEOUT: true,
  WEBSITE_SERVER_ERROR: true,
  WEBSITE_BLOCKED: true,
  WEBSITE_NOT_FOUND: true,
  REMOTE_NOT_FOUND: true,
  REMOTE_HTTP_ERROR: true,
  REMOTE_FETCH_FAILED: true,
  ASSET_FETCH_FAILED: true,
  CAPTURE_FAILED: true,
  WORKER_INTERRUPTED: true,
  JOB_TIMEOUT: true,
  DECODE_FAILED: true,
};

/**
 * Classifies a failed image strictly by typed error code or numeric HTTP
 * status. Raw exception messages are never inspected.
 */
export function classifyImageFailureCode(
  code: string | null | undefined,
  httpStatus: number | null | undefined,
): ImageFailureCategoryKey {
  const normalized = code?.trim().toUpperCase();
  if (normalized && Object.hasOwn(STORAGE_CODES, normalized)) return "storage_failed";
  if (normalized && Object.hasOwn(SECURITY_CODES, normalized)) return "security_rejected";
  if (normalized && Object.hasOwn(FORMAT_CODES, normalized)) return "format_unsupported";
  if (typeof httpStatus === "number" && httpStatus > 0) {
    if (httpStatus === 429 || httpStatus === 401 || httpStatus === 403) {
      return "access_restricted";
    }
    if (httpStatus === 404 || httpStatus === 410 || httpStatus >= 500) {
      return "connection_failed";
    }
  }
  if (!normalized) return "unspecified";
  if (Object.hasOwn(ACCESS_CODES, normalized)) return "access_restricted";
  if (Object.hasOwn(CONNECTION_CODES, normalized)) return "connection_failed";
  return "unspecified";
}

export interface ImageFailureCandidate {
  id: string;
  url: string;
  format: string | null;
  failureCode: string | null;
  httpStatus: number | null;
  error?: string | null;
}

export interface ImageFailureGroup<T extends ImageFailureCandidate> {
  categoryKey: ImageFailureCategoryKey;
  count: number;
  images: T[];
}

export function groupImageFailures<T extends ImageFailureCandidate>(
  failedImages: readonly T[],
): ImageFailureGroup<T>[] {
  const buckets = new Map<ImageFailureCategoryKey, T[]>();
  for (const image of failedImages) {
    const key = classifyImageFailureCode(image.failureCode, image.httpStatus);
    const existing = buckets.get(key);
    if (existing) existing.push(image);
    else buckets.set(key, [image]);
  }
  const groups: ImageFailureGroup<T>[] = [];
  for (const key of CATEGORY_ORDER) {
    const images = buckets.get(key);
    if (images && images.length > 0) {
      groups.push({ categoryKey: key, count: images.length, images });
    }
  }
  return groups.sort((left, right) => right.count - left.count);
}

/** Hostname for display only; invalid URLs have no host to show. */
export function hostnameFromUrl(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

export interface FailedResourceEvidence {
  code: string | null;
  httpStatus: number | null;
}

export interface ResourceFailureClassification {
  code: ExtractionErrorCode;
  httpStatus?: number;
  failedCount: number;
}

const CODE_PRIORITY: readonly ExtractionErrorCode[] = [
  "JOB_TIMEOUT",
  "WORKER_INTERRUPTED",
  "STORAGE_FAILED",
  "FETCH_TIMEOUT",
  "WEBSITE_NAVIGATION_TIMEOUT",
  "ASSET_FETCH_FAILED",
  "CAPTURE_FAILED",
  "NO_ANALYZABLE_CONTENT",
  "WEBSITE_ACCESS_DENIED",
  "WEBSITE_RATE_LIMITED",
  "WEBSITE_NOT_FOUND",
  "WEBSITE_SERVER_ERROR",
  "WEBSITE_BLOCKED",
];

function dominantStatus(rows: readonly FailedResourceEvidence[]): number | undefined {
  const counts = new Map<number, number>();
  for (const row of rows) {
    if (typeof row.httpStatus !== "number" || row.httpStatus < 400) continue;
    counts.set(row.httpStatus, (counts.get(row.httpStatus) ?? 0) + 1);
  }
  let winner: number | undefined;
  let best = 0;
  for (const [status, count] of counts) {
    if (count > best || (count === best && winner !== undefined && status < winner)) {
      winner = status;
      best = count;
    }
  }
  return winner;
}

function dominantCode(rows: readonly FailedResourceEvidence[]): ExtractionErrorCode | undefined {
  const counts = new Map<ExtractionErrorCode, number>();
  for (const row of rows) {
    const code = CODE_PRIORITY.find((candidate) => candidate === row.code);
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  let winner: ExtractionErrorCode | undefined;
  let best = 0;
  for (const code of CODE_PRIORITY) {
    const count = counts.get(code) ?? 0;
    if (count > best) {
      winner = code;
      best = count;
    }
  }
  return winner;
}

function allRowsShare(
  rows: readonly FailedResourceEvidence[],
  predicate: (row: FailedResourceEvidence) => boolean,
): boolean {
  return rows.length > 0 && rows.every(predicate);
}

/**
 * Classifies an all-failed image run only from structured HTTP/code evidence.
 * A mixed cause set is reported as an asset-level failure instead of blaming a
 * single website response.
 */
export function classifyImageFailures(
  rows: readonly FailedResourceEvidence[],
): ResourceFailureClassification {
  const failedCount = rows.length;
  if (failedCount === 0) return { code: "NO_ANALYZABLE_CONTENT", failedCount };
  const sharedCode = allRowsShare(rows, (row) => row.code === rows[0]?.code)
    ? dominantCode(rows)
    : undefined;
  const sharedStatus = allRowsShare(rows, (row) => row.httpStatus === rows[0]?.httpStatus)
    ? dominantStatus(rows)
    : undefined;
  if (sharedCode) {
    return {
      code: sharedCode,
      failedCount,
      ...(sharedStatus === undefined ? {} : { httpStatus: sharedStatus }),
    };
  }
  if (sharedStatus !== undefined) {
    return {
      code: extractionErrorCodeForHttpStatus(sharedStatus),
      httpStatus: sharedStatus,
      failedCount,
    };
  }
  return { code: "ASSET_FETCH_FAILED", failedCount };
}
