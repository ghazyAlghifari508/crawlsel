import {
  type ExtractionErrorCode,
  extractionErrorCodeForHttpStatus,
  isExtractionErrorCode,
} from "~/lib/errors";

export interface CrawlFailureEvidence {
  code: string | null;
  httpStatus: number | null;
}

export interface CrawlFailureClassification {
  code: ExtractionErrorCode;
  httpStatus?: number;
  failedCount: number;
}

const CODE_PRIORITY: ReadonlyArray<ExtractionErrorCode> = [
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

function dominantStatus(rows: ReadonlyArray<CrawlFailureEvidence>): number | undefined {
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

function dominantCode(rows: ReadonlyArray<CrawlFailureEvidence>): ExtractionErrorCode | undefined {
  const counts = new Map<ExtractionErrorCode, number>();
  for (const row of rows) {
    if (!isExtractionErrorCode(row.code)) continue;
    counts.set(row.code, (counts.get(row.code) ?? 0) + 1);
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

/**
 * Classifies a crawl run where no page completed. HTTP status evidence wins
 * when present; otherwise the most frequent typed failure code is reported.
 */
export function classifyCrawlFailures(
  rows: ReadonlyArray<CrawlFailureEvidence>,
): CrawlFailureClassification {
  const failedCount = rows.length;
  if (failedCount === 0) return { code: "NO_ANALYZABLE_CONTENT", failedCount };
  const status = dominantStatus(rows);
  if (status !== undefined) {
    return {
      code: extractionErrorCodeForHttpStatus(status),
      httpStatus: status,
      failedCount,
    };
  }
  const code = dominantCode(rows);
  if (code) return { code, failedCount };
  return { code: "NO_ANALYZABLE_CONTENT", failedCount };
}
