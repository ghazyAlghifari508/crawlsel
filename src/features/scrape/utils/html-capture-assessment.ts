import {
  type ExtractionErrorCode,
  type ExtractionFailureReason,
  extractionErrorCodeForHttpStatus,
} from "~/lib/errors";

const MIN_ANALYZABLE_HTML_BYTES = 200;
const MIN_VISIBLE_TEXT_CHARS = 12;

const SCRIPTISH_BLOCK = /<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const COMMENT_BLOCK = /<!--[\s\S]*?-->/g;
const TAG = /<[^>]*>/g;
const EMBEDDED_MEDIA = /<(img|picture|video|audio|canvas|iframe|embed|object|source)\b/i;
const CSS_BACKGROUND_URL = /background(?:-image)?\s*:[^;"']*url\(/i;

export type HtmlCaptureReason = "ok" | "too-small" | "no-meaningful-content";

export interface HtmlCaptureAssessment {
  bytes: number;
  hasMeaningfulContent: boolean;
  reason: HtmlCaptureReason;
}

export function assessHtmlCapture(html: string): HtmlCaptureAssessment {
  const bytes = Buffer.byteLength(html, "utf8");
  const markup = html.replace(COMMENT_BLOCK, "").replace(SCRIPTISH_BLOCK, "");
  const text = markup
    .replace(TAG, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length >= MIN_VISIBLE_TEXT_CHARS) {
    return { bytes, hasMeaningfulContent: true, reason: "ok" };
  }
  if (EMBEDDED_MEDIA.test(markup) || CSS_BACKGROUND_URL.test(markup)) {
    return { bytes, hasMeaningfulContent: true, reason: "ok" };
  }
  return {
    bytes,
    hasMeaningfulContent: false,
    reason: bytes < MIN_ANALYZABLE_HTML_BYTES ? "too-small" : "no-meaningful-content",
  };
}

export function htmlCaptureFailureMessage(assessment: HtmlCaptureAssessment): string {
  if (assessment.reason === "too-small") {
    return "The page returned a document far smaller than a complete HTML page.";
  }
  return "The page rendered HTML without visible content. Capture is not considered successful.";
}

export function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

export function classifyNavigationFailure({
  timedOut,
  status,
}: {
  timedOut: boolean;
  status: number;
}): ExtractionErrorCode | null {
  if (status >= 400) return extractionErrorCodeForHttpStatus(status);
  if (status > 0) return null;
  return timedOut ? "WEBSITE_NAVIGATION_TIMEOUT" : "WEBSITE_BLOCKED";
}

export function classifyEmptyCapture({
  reason,
  resourceLoadTimedOut,
  captureAssetFailures,
}: {
  reason: HtmlCaptureReason;
  resourceLoadTimedOut: boolean;
  captureAssetFailures: number;
}): { code: ExtractionErrorCode; failureReason: ExtractionFailureReason } {
  if (resourceLoadTimedOut) {
    return { code: "NO_ANALYZABLE_CONTENT", failureReason: "resource-load-timeout" };
  }
  if (captureAssetFailures > 0) {
    return { code: "ASSET_FETCH_FAILED", failureReason: "asset-unavailable" };
  }
  return {
    code: "NO_ANALYZABLE_CONTENT",
    failureReason: reason === "too-small" ? "too-small" : "no-meaningful-content",
  };
}

export function httpStatusMessage(status: number, retryAfterSeconds?: number): string {
  if (status === 429) {
    return retryAfterSeconds === undefined
      ? "The website is rate limiting requests (HTTP 429). Capture is not retried so the site is not loaded further."
      : `The website is rate limiting requests (HTTP 429) and asked to wait about ${retryAfterSeconds} seconds before the next request.`;
  }
  if (status === 401 || status === 403) {
    return `The website denied automated access (HTTP ${status}). This page requires authorized access and cannot be captured as evidence.`;
  }
  if (status === 404 || status === 410) {
    return `The website responded with HTTP ${status}. The page was not found.`;
  }
  if (status >= 500) {
    return `The website responded with HTTP ${status} from its server. Try again after the site recovers.`;
  }
  return `The website responded with HTTP ${status}. Capture cannot be used as evidence.`;
}
