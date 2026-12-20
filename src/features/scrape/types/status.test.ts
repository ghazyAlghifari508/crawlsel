import { describe, expect, it } from "vitest";
import {
  artifactReferenceSchema,
  extractionResultReferenceSchema,
} from "~/features/scrape/types/results";
import {
  canTransitionScrapeStatus,
  isActiveScrapeStatus,
  isTerminalScrapeStatus,
  scrapeProgressForStatus,
} from "~/features/scrape/types/status";
import {
  ExtractionError,
  errorSourceForCode,
  extractionErrorCodeForHttpStatus,
  extractionFailureReasonForCode,
  httpStatusForErrorCode,
  isExtractionErrorCode,
  isRetryableExtractionErrorCode,
  parseRetryAfterSeconds,
} from "~/lib/errors";

describe("extraction errors", () => {
  it("maps codes to stable source, failure reason and HTTP status", () => {
    expect(errorSourceForCode("PRIVATE_URL_BLOCKED")).toBe("request");
    expect(errorSourceForCode("WEBSITE_NOT_FOUND")).toBe("website");
    expect(errorSourceForCode("JOB_TIMEOUT")).toBe("worker");
    expect(extractionFailureReasonForCode("NO_ANALYZABLE_CONTENT")).toBe("no-meaningful-content");
    expect(httpStatusForErrorCode("UNSUPPORTED_MODE")).toBe(501);
    expect(extractionErrorCodeForHttpStatus(429)).toBe("WEBSITE_RATE_LIMITED");
    expect(extractionErrorCodeForHttpStatus(403)).toBe("WEBSITE_ACCESS_DENIED");
    expect(extractionErrorCodeForHttpStatus(404)).toBe("WEBSITE_NOT_FOUND");
    expect(extractionErrorCodeForHttpStatus(503)).toBe("WEBSITE_SERVER_ERROR");
  });

  it("classifies retryable and non-retryable codes", () => {
    expect(isRetryableExtractionErrorCode("JOB_TIMEOUT")).toBe(true);
    expect(isRetryableExtractionErrorCode("WORKER_INTERRUPTED")).toBe(true);
    expect(isRetryableExtractionErrorCode("UNSUPPORTED_MODE")).toBe(false);
    expect(isRetryableExtractionErrorCode("INVALID_URL")).toBe(false);
    expect(isRetryableExtractionErrorCode("UNKNOWN")).toBe(false);
    expect(isExtractionErrorCode("STORAGE_FAILED")).toBe(true);
    expect(isExtractionErrorCode("NOT_A_CODE")).toBe(false);
  });

  it("constructs typed errors with optional evidence", () => {
    const error = new ExtractionError("WEBSITE_RATE_LIMITED", undefined, {
      retryAfterSeconds: 12,
      httpStatus: 429,
      finalUrl: "https://sample.example/",
    });
    expect(error).toMatchObject({
      code: "WEBSITE_RATE_LIMITED",
      source: "website",
      failureReason: "rate-limited",
      retryAfterSeconds: 12,
      httpStatus: 429,
      finalUrl: "https://sample.example/",
    });
  });

  it("parses only real Retry-After values", () => {
    expect(parseRetryAfterSeconds("12")).toBe(12);
    expect(parseRetryAfterSeconds("1.2")).toBe(2);
    expect(parseRetryAfterSeconds("Thu, 01 Jan 1970 00:00:10 GMT", 0)).toBe(10);
    expect(parseRetryAfterSeconds("-1")).toBeUndefined();
    expect(parseRetryAfterSeconds("not a date")).toBeUndefined();
    expect(parseRetryAfterSeconds(undefined)).toBeUndefined();
  });
});

describe("job status contract", () => {
  it("distinguishes active and terminal statuses", () => {
    expect(isActiveScrapeStatus("queued")).toBe(true);
    expect(isActiveScrapeStatus("saving")).toBe(true);
    expect(isActiveScrapeStatus("completed")).toBe(false);
    expect(isTerminalScrapeStatus("failed")).toBe(true);
    expect(isTerminalScrapeStatus("capturing")).toBe(false);
  });

  it("allows only explicit lifecycle transitions", () => {
    expect(canTransitionScrapeStatus("queued", "capturing")).toBe(true);
    expect(canTransitionScrapeStatus("capturing", "extracting")).toBe(true);
    expect(canTransitionScrapeStatus("saving", "completed")).toBe(true);
    expect(canTransitionScrapeStatus("failed", "queued")).toBe(true);
    expect(canTransitionScrapeStatus("completed", "queued")).toBe(false);
    expect(canTransitionScrapeStatus("queued", "completed")).toBe(false);
  });

  it("derives progress from persisted status and mode", () => {
    expect(scrapeProgressForStatus("queued", "html")).toBe(15);
    expect(scrapeProgressForStatus("capturing", "html")).toBe(40);
    expect(scrapeProgressForStatus("capturing", "design")).toBe(30);
    expect(scrapeProgressForStatus("completed", "crawl")).toBe(100);
    expect(scrapeProgressForStatus("failed", "design")).toBe(0);
  });
});

describe("result and artifact references", () => {
  const artifact = {
    id: "artifact-1",
    kind: "html",
    contentType: "text/html",
    byteLength: 120,
    sha256: "a".repeat(64),
    createdAt: "2026-12-20T00:00:00.000Z",
  } as const;

  it("validates artifact references and mode-discriminated results", () => {
    expect(artifactReferenceSchema.parse(artifact)).toEqual(artifact);
    expect(
      extractionResultReferenceSchema.parse({
        jobId: "job-1",
        completedAt: "2026-12-20T00:00:00.000Z",
        mode: "html",
        finalUrl: "https://sample.example/",
        title: "Sample",
        artifacts: {
          html: artifact,
          previewHtml: { ...artifact, id: "artifact-2", kind: "preview_html" },
        },
      }),
    ).toMatchObject({ mode: "html" });
  });

  it("rejects fabricated hashes and mismatched mode payloads", () => {
    expect(() => artifactReferenceSchema.parse({ ...artifact, sha256: "xyz" })).toThrow();
    expect(() =>
      extractionResultReferenceSchema.parse({
        jobId: "job-1",
        completedAt: "2026-12-20T00:00:00.000Z",
        mode: "images",
        outcome: "complete",
        counts: { discovered: 1, processed: 1, saved: 1, failed: 0 },
        artifacts: { html: artifact },
      }),
    ).toThrow();
  });
});
