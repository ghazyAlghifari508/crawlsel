import type { ScrapeMetadata } from "~/db/schema";
import { resolveScrapeRetryDecision } from "~/features/scrape/utils/retry-policy";
import { isExtractionErrorCode } from "~/lib/errors";
import type { ScrapeStatus } from "./status";

export interface ScrapeErrorPresentation {
  title: string;
  guidance: string;
  retryable: boolean;
  retryHint: string | null;
  /** Known extraction code; an unclassified failure is reported honestly. */
  errorCode: string;
  failedAtStage: ScrapeStatus | null;
  retryAfterExpiresAt: string | null;
  retryAfterRemaining: number | null;
}

const STACK_TRACE_MARKERS = [
  /\n\s*at\s+\S/,
  /\bECONNREFUSED\b/,
  /\bETIMEDOUT\b/,
  /\bstack\b/i,
  /\/[^\s]*\.(?:ts|js):\d+:\d+/,
  /\b(?:Error|TypeError|RangeError):\s/,
];

/**
 * Public failure copy must never expose a raw server exception. A message is
 * reused only when it reads as authored guidance: one line, bounded, and free
 * of stack-trace or driver-error markers.
 */
function sanitizePublicMessage(message: string | null | undefined): string | null {
  if (typeof message !== "string") return null;
  const trimmed = message.trim();
  if (trimmed.length === 0 || trimmed.length > 240) return null;
  if (trimmed.includes("\n") || trimmed.includes("\r")) return null;
  for (const marker of STACK_TRACE_MARKERS) if (marker.test(trimmed)) return null;
  return trimmed;
}

const FALLBACK_COPY = {
  title: "Processing stopped unexpectedly",
  guidance: "Retry from the same link; if it keeps failing, try another page.",
};

const ERROR_COPY: Partial<Record<string, { title: string; guidance: string }>> = {
  INVALID_REQUEST: {
    title: "The request was not valid",
    guidance: "Check the URL and extraction settings, then submit again.",
  },
  INVALID_URL: {
    title: "The website URL is not valid",
    guidance: "Use a complete public website address such as https://example.com.",
  },
  PRIVATE_URL_BLOCKED: {
    title: "This address cannot be extracted",
    guidance:
      "Only public websites are allowed. Internal, private and metadata addresses are blocked.",
  },
  QUEUE_CAPACITY: {
    title: "Too many active extractions",
    guidance: "Wait for an active extraction to finish before starting another one.",
  },
  RATE_LIMITED: {
    title: "Request limit reached",
    guidance: "Too many requests were made. Wait a moment and try again.",
  },
  WEBSITE_RATE_LIMITED: {
    title: "The website is limiting requests",
    guidance: "The site asked automated clients to slow down. Retry after the cooldown.",
  },
  WEBSITE_ACCESS_DENIED: {
    title: "The website denied access",
    guidance: "This site does not allow automated access. Try a public page instead.",
  },
  WEBSITE_NOT_FOUND: {
    title: "The page was not found",
    guidance: "Check the URL; the site returned that the page does not exist.",
  },
  WEBSITE_BLOCKED: {
    title: "The website could not be reached",
    guidance: "The site may be down or blocking automated clients. Try again later.",
  },
  WEBSITE_SERVER_ERROR: {
    title: "The website returned an error",
    guidance: "The site itself failed. Try again when it recovers.",
  },
  WEBSITE_NAVIGATION_TIMEOUT: {
    title: "The page took too long to load",
    guidance: "The site did not finish loading in time. Try again or use a lighter page.",
  },
  CAPTURE_FAILED: {
    title: "The page could not be captured",
    guidance: "The content could not be read from this page. Try another URL.",
  },
  JOB_TIMEOUT: {
    title: "The extraction timed out",
    guidance: "The job exceeded the system time limit. Retrying can succeed for a smaller page.",
  },
  WORKER_INTERRUPTED: {
    title: "Processing was interrupted",
    guidance: "The worker stopped before finishing. Retry the extraction.",
  },
  NO_ANALYZABLE_CONTENT: {
    title: "Not enough content to analyze",
    guidance: "The page had little readable content. Try a richer page.",
  },
  STORAGE_FAILED: {
    title: "The result could not be saved",
    guidance: "Try again; if it persists, the storage configuration needs attention.",
  },
  UNSUPPORTED_MODE: {
    title: "This extraction mode is not available",
    guidance: "The server does not have a handler for this mode. Nothing was queued.",
  },
};

export interface ErrorPresentationInput {
  metadata: Pick<
    ScrapeMetadata,
    "errorDetail" | "errorMessage" | "failedAtStage" | "retryAfterSeconds" | "retryAfterExpiresAt"
  >;
  status: ScrapeStatus;
  activeJobs?: number;
  maxActiveJobs?: number;
  now?: number;
}

export function presentScrapeError(input: ErrorPresentationInput): ScrapeErrorPresentation {
  const now = input.now ?? Date.now();
  const code = input.metadata.errorDetail ?? "UNEXPECTED_ERROR";
  const known = isExtractionErrorCode(code);
  // Unknown failures may show a stored message only after it passes the public
  // copy sanitizer; a raw exception never reaches the card.
  const copy = ERROR_COPY[code] ?? {
    ...FALLBACK_COPY,
    guidance: sanitizePublicMessage(input.metadata.errorMessage) ?? FALLBACK_COPY.guidance,
  };
  const expiresAt = input.metadata.retryAfterExpiresAt ?? null;
  const remaining =
    expiresAt && Number.isFinite(Date.parse(expiresAt))
      ? Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000))
      : typeof input.metadata.retryAfterSeconds === "number"
        ? Math.max(0, Math.ceil(input.metadata.retryAfterSeconds))
        : null;
  const decision = resolveScrapeRetryDecision({
    status: input.status,
    errorCode: known ? code : null,
    retryAfterExpiresAt: expiresAt,
    activeJobs: input.activeJobs ?? 0,
    maxActiveJobs: input.maxActiveJobs ?? 0,
    now,
  });
  const blockedByCapacity = !decision.allowed && decision.code === "QUEUE_CAPACITY";
  const coolingDown = !decision.allowed && (decision.retryAfterSeconds ?? 0) > 0;
  return {
    ...copy,
    // The button stays enabled for a cooldown or a full queue: the server is the
    // single authority on whether a retry is accepted, and it returns the reason.
    retryable: decision.allowed || blockedByCapacity || coolingDown,
    retryHint: !decision.allowed && (blockedByCapacity || coolingDown) ? decision.message : null,
    errorCode: known ? code : "UNEXPECTED_ERROR",
    failedAtStage: input.metadata.failedAtStage ?? null,
    retryAfterExpiresAt: expiresAt,
    retryAfterRemaining: remaining,
  };
}
