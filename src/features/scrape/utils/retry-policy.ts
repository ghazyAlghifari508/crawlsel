import type { ScrapeStatus } from "~/features/scrape/types/status";
import {
  ExtractionError,
  type ExtractionErrorCode,
  isRetryableExtractionErrorCode,
} from "~/lib/errors";

export interface ScrapeRetryDecisionInput {
  status: ScrapeStatus | string;
  errorCode: string | null;
  retryAfterExpiresAt: string | null;
  activeJobs: number;
  maxActiveJobs: number;
  now?: number;
}

export type ScrapeRetryDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: ExtractionErrorCode;
      message: string;
      retryAfterSeconds?: number;
    };

function cooldownRemainingSeconds(expiresAt: string | null, now: number): number | null {
  if (!expiresAt) {
    return null;
  }
  const target = Date.parse(expiresAt);
  if (!Number.isFinite(target)) {
    return null;
  }
  const remaining = Math.ceil((target - now) / 1000);
  return remaining > 0 ? remaining : null;
}

export function resolveScrapeRetryDecision({
  status,
  errorCode,
  retryAfterExpiresAt,
  activeJobs,
  maxActiveJobs,
  now = Date.now(),
}: ScrapeRetryDecisionInput): ScrapeRetryDecision {
  if (status !== "failed") {
    return {
      allowed: false,
      code: "INVALID_REQUEST",
      message: "Only failed jobs can be retried.",
    };
  }
  const remaining = cooldownRemainingSeconds(retryAfterExpiresAt, now);
  if (remaining !== null) {
    return {
      allowed: false,
      code: "WEBSITE_RATE_LIMITED",
      message: "The website is still limiting automated requests. Wait until the cooldown ends.",
      retryAfterSeconds: remaining,
    };
  }
  if (!isRetryableExtractionErrorCode(errorCode)) {
    return {
      allowed: false,
      code:
        errorCode === "INVALID_URL" ||
        errorCode === "PRIVATE_URL_BLOCKED" ||
        errorCode === "WEBSITE_ACCESS_DENIED" ||
        errorCode === "WEBSITE_NOT_FOUND" ||
        errorCode === "UNSUPPORTED_MODE"
          ? errorCode
          : "RETRY_EXHAUSTED",
      message: "Retry is not available for this failure. Use another URL or mode.",
    };
  }
  if (activeJobs >= maxActiveJobs) {
    return {
      allowed: false,
      code: "QUEUE_CAPACITY",
      message: "Wait for active extraction jobs to finish before starting another one.",
    };
  }
  return { allowed: true };
}

export function assertScrapeRetryAllowed(decision: ScrapeRetryDecision): void {
  if (decision.allowed) return;
  throw new ExtractionError(decision.code, decision.message, {
    ...(decision.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: decision.retryAfterSeconds }),
  });
}
