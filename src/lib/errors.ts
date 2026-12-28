export class AuthenticationError extends Error {
  readonly code = "UNAUTHENTICATED";
  readonly status = 401;

  constructor() {
    super("UNAUTHENTICATED");
    this.name = "AuthenticationError";
  }
}

export class ForbiddenError extends Error {
  readonly code = "FORBIDDEN";
  readonly status = 403;

  constructor(message = "Forbidden.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

const EXTRACTION_ERROR_CODES = {
  INVALID_REQUEST: "The extraction request is not valid.",
  INVALID_URL: "The website URL is not valid.",
  PRIVATE_URL_BLOCKED: "The destination is not an allowed public website address.",
  INSUFFICIENT_CREDITS: "You do not have enough credits to run this extraction.",
  PLAN_ENTITLEMENT_EXCEEDED: "The requested extraction exceeds your current plan entitlement.",
  QUEUE_CAPACITY: "Wait for an active extraction to finish before starting another one.",
  RATE_LIMITED: "The request rate limit was reached. Try again later.",
  FETCH_TIMEOUT: "The website took too long to respond to a resource request.",
  WEBSITE_BLOCKED: "The website could not be reached by the extraction system.",
  WEBSITE_RATE_LIMITED: "The website is rate limiting requests. Try again later.",
  WEBSITE_ACCESS_DENIED:
    "The website denied automated access. This site cannot be captured without authorized access.",
  WEBSITE_NOT_FOUND: "The website responded that the page was not found. Check the URL.",
  WEBSITE_SERVER_ERROR: "The website returned a server error. Try again when the site recovers.",
  WEBSITE_NAVIGATION_TIMEOUT:
    "The website did not finish loading the page within the system time limit.",
  CAPTURE_FAILED: "The system could not prepare or capture the website page.",
  ASSET_FETCH_FAILED: "A page resource could not be retrieved so the result could not be analyzed.",
  JOB_TIMEOUT: "The job stopped because it exceeded the system time limit.",
  WORKER_INTERRUPTED:
    "Processing stopped before completion because a worker did not finish the job.",
  NO_ANALYZABLE_CONTENT: "The system did not find enough content to analyze.",
  STORAGE_FAILED: "The result could not be stored or the job lease is no longer valid.",
  RETRY_EXHAUSTED: "The recovery retry limit has been reached.",
  UNSUPPORTED_MODE: "This extraction mode is not implemented yet.",
  BROWSER_CAPACITY: "The browser provider has no available capacity to run this job.",
  ARTIFACT_INVALID: "The artifact content is not valid for the requested kind.",
  ARTIFACT_TOO_LARGE: "The artifact exceeds the allowed size limit.",
  UNEXPECTED_ERROR: "Processing stopped because of an unexpected technical failure.",
} as const;

export type ExtractionErrorCode = keyof typeof EXTRACTION_ERROR_CODES;

export type ExtractionErrorSource =
  "request" | "website" | "capture" | "asset" | "worker" | "storage" | "internal";

export type ExtractionFailureReason =
  | "invalid-request"
  | "insufficient-credits"
  | "plan-entitlement-exceeded"
  | "queue-capacity"
  | "app-rate-limited"
  | "invalid-url"
  | "private-url"
  | "transport-timeout"
  | "connection-failed"
  | "rate-limited"
  | "access-denied"
  | "not-found"
  | "server-error"
  | "navigation-timeout"
  | "resource-load-timeout"
  | "content-capture"
  | "browser-init"
  | "browser-disconnect"
  | "browser-capacity"
  | "page-content"
  | "image-discovery"
  | "asset-unavailable"
  | "asset-too-large"
  | "too-small"
  | "no-meaningful-content"
  | "job-timeout"
  | "lease-lost"
  | "worker-interrupted"
  | "storage-failed"
  | "job-finalization"
  | "artifact-invalid"
  | "artifact-too-large"
  | "unsupported-mode"
  | "unknown";

const ERROR_SOURCES: Record<ExtractionErrorCode, ExtractionErrorSource> = {
  INVALID_REQUEST: "request",
  INVALID_URL: "request",
  PRIVATE_URL_BLOCKED: "request",
  INSUFFICIENT_CREDITS: "request",
  PLAN_ENTITLEMENT_EXCEEDED: "request",
  QUEUE_CAPACITY: "request",
  RATE_LIMITED: "request",
  FETCH_TIMEOUT: "website",
  WEBSITE_BLOCKED: "website",
  WEBSITE_RATE_LIMITED: "website",
  WEBSITE_ACCESS_DENIED: "website",
  WEBSITE_NOT_FOUND: "website",
  WEBSITE_SERVER_ERROR: "website",
  WEBSITE_NAVIGATION_TIMEOUT: "website",
  CAPTURE_FAILED: "capture",
  ASSET_FETCH_FAILED: "asset",
  JOB_TIMEOUT: "worker",
  WORKER_INTERRUPTED: "worker",
  NO_ANALYZABLE_CONTENT: "capture",
  STORAGE_FAILED: "storage",
  RETRY_EXHAUSTED: "internal",
  UNSUPPORTED_MODE: "internal",
  BROWSER_CAPACITY: "capture",
  ARTIFACT_INVALID: "storage",
  ARTIFACT_TOO_LARGE: "storage",
  UNEXPECTED_ERROR: "internal",
};

const FAILURE_REASONS: Record<ExtractionErrorCode, ExtractionFailureReason> = {
  INVALID_REQUEST: "invalid-request",
  INVALID_URL: "invalid-url",
  PRIVATE_URL_BLOCKED: "private-url",
  INSUFFICIENT_CREDITS: "insufficient-credits",
  PLAN_ENTITLEMENT_EXCEEDED: "plan-entitlement-exceeded",
  QUEUE_CAPACITY: "queue-capacity",
  RATE_LIMITED: "app-rate-limited",
  FETCH_TIMEOUT: "transport-timeout",
  WEBSITE_BLOCKED: "connection-failed",
  WEBSITE_RATE_LIMITED: "rate-limited",
  WEBSITE_ACCESS_DENIED: "access-denied",
  WEBSITE_NOT_FOUND: "not-found",
  WEBSITE_SERVER_ERROR: "server-error",
  WEBSITE_NAVIGATION_TIMEOUT: "navigation-timeout",
  CAPTURE_FAILED: "content-capture",
  ASSET_FETCH_FAILED: "asset-unavailable",
  JOB_TIMEOUT: "job-timeout",
  WORKER_INTERRUPTED: "worker-interrupted",
  NO_ANALYZABLE_CONTENT: "no-meaningful-content",
  STORAGE_FAILED: "storage-failed",
  RETRY_EXHAUSTED: "unknown",
  UNSUPPORTED_MODE: "unsupported-mode",
  BROWSER_CAPACITY: "browser-capacity",
  ARTIFACT_INVALID: "artifact-invalid",
  ARTIFACT_TOO_LARGE: "artifact-too-large",
  UNEXPECTED_ERROR: "unknown",
};

const HTTP_STATUSES: Record<ExtractionErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_URL: 400,
  PRIVATE_URL_BLOCKED: 400,
  INSUFFICIENT_CREDITS: 402,
  PLAN_ENTITLEMENT_EXCEEDED: 403,
  QUEUE_CAPACITY: 409,
  RATE_LIMITED: 429,
  FETCH_TIMEOUT: 502,
  WEBSITE_BLOCKED: 502,
  WEBSITE_RATE_LIMITED: 429,
  WEBSITE_ACCESS_DENIED: 502,
  WEBSITE_NOT_FOUND: 502,
  WEBSITE_SERVER_ERROR: 502,
  WEBSITE_NAVIGATION_TIMEOUT: 502,
  CAPTURE_FAILED: 500,
  ASSET_FETCH_FAILED: 502,
  JOB_TIMEOUT: 503,
  WORKER_INTERRUPTED: 503,
  NO_ANALYZABLE_CONTENT: 500,
  STORAGE_FAILED: 500,
  RETRY_EXHAUSTED: 400,
  UNSUPPORTED_MODE: 501,
  BROWSER_CAPACITY: 503,
  ARTIFACT_INVALID: 400,
  ARTIFACT_TOO_LARGE: 413,
  UNEXPECTED_ERROR: 500,
};

const NON_RETRYABLE_CODES: Partial<Record<ExtractionErrorCode, true>> = {
  INVALID_REQUEST: true,
  INVALID_URL: true,
  PRIVATE_URL_BLOCKED: true,
  PLAN_ENTITLEMENT_EXCEEDED: true,
  WEBSITE_ACCESS_DENIED: true,
  WEBSITE_NOT_FOUND: true,
  RETRY_EXHAUSTED: true,
  UNSUPPORTED_MODE: true,
  ARTIFACT_INVALID: true,
};

export function isExtractionErrorCode(value: unknown): value is ExtractionErrorCode {
  return typeof value === "string" && Object.hasOwn(EXTRACTION_ERROR_CODES, value);
}

export function errorSourceForCode(code: ExtractionErrorCode): ExtractionErrorSource {
  return ERROR_SOURCES[code];
}

export function extractionFailureReasonForCode(code: ExtractionErrorCode): ExtractionFailureReason {
  return FAILURE_REASONS[code];
}

export function httpStatusForErrorCode(code: ExtractionErrorCode): number {
  return HTTP_STATUSES[code];
}

export function isRetryableExtractionErrorCode(code: string | null | undefined): boolean {
  if (!isExtractionErrorCode(code)) {
    return false;
  }
  return NON_RETRYABLE_CODES[code] !== true;
}

export interface ExtractionErrorOptions extends ErrorOptions {
  retryAfterSeconds?: number;
  httpStatus?: number;
  finalUrl?: string;
  failureReason?: ExtractionFailureReason;
  requiredCredits?: number;
  availableCredits?: number;
  limit?: number;
  requested?: number;
  plan?: string;
}

export class ExtractionError extends Error {
  readonly code: ExtractionErrorCode;
  readonly source: ExtractionErrorSource;
  readonly failureReason: ExtractionFailureReason;
  readonly retryAfterSeconds?: number;
  readonly httpStatus?: number;
  readonly finalUrl?: string;
  readonly requiredCredits?: number;
  readonly availableCredits?: number;
  readonly limit?: number;
  readonly requested?: number;
  readonly plan?: string;

  constructor(code: ExtractionErrorCode, message?: string, options: ExtractionErrorOptions = {}) {
    super(message ?? EXTRACTION_ERROR_CODES[code], {
      ...(options.cause === undefined ? {} : { cause: options.cause }),
    });
    this.name = "ExtractionError";
    this.code = code;
    this.source = errorSourceForCode(code);
    this.failureReason = options.failureReason ?? extractionFailureReasonForCode(code);
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.httpStatus = options.httpStatus;
    this.finalUrl = options.finalUrl;
    this.requiredCredits = options.requiredCredits;
    this.availableCredits = options.availableCredits;
    this.limit = options.limit;
    this.requested = options.requested;
    this.plan = options.plan;
  }
}

const HTTP_STATUS_ERROR_CODES: ReadonlyArray<{
  test: (status: number) => boolean;
  code: ExtractionErrorCode;
}> = [
  { test: (status) => status === 429, code: "WEBSITE_RATE_LIMITED" },
  { test: (status) => status === 401 || status === 403, code: "WEBSITE_ACCESS_DENIED" },
  { test: (status) => status === 404 || status === 410, code: "WEBSITE_NOT_FOUND" },
  { test: (status) => status >= 500, code: "WEBSITE_SERVER_ERROR" },
  { test: () => true, code: "WEBSITE_BLOCKED" },
];

export function extractionErrorCodeForHttpStatus(status: number): ExtractionErrorCode {
  return HTTP_STATUS_ERROR_CODES.find((entry) => entry.test(status))?.code ?? "WEBSITE_BLOCKED";
}

export function parseRetryAfterSeconds(
  value: string | null | undefined,
  now = Date.now(),
): number | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
  }
  const date = Date.parse(trimmed);
  if (!Number.isFinite(date)) {
    return undefined;
  }
  return Math.max(0, Math.ceil((date - now) / 1000));
}
