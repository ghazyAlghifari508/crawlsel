import type { ScrapeMode } from "~/features/scrape/types/status";

/**
 * Typed client for the extraction HTTP boundary. Every response is an unknown
 * until it passes a schema, so the UI never trusts a shape the server did not
 * promise.
 */

export class ScrapeApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ScrapeApiError";
    this.code = code;
    this.status = status;
  }
}

async function readError(response: Response): Promise<ScrapeApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const record = typeof body === "object" && body !== null ? body : {};
  const errorValue = Reflect.get(record, "error");
  const codeValue = Reflect.get(record, "code");
  const message = typeof errorValue === "string" ? errorValue : "The request failed.";
  const code = typeof codeValue === "string" ? codeValue : "UNEXPECTED_ERROR";
  return new ScrapeApiError(message, code, response.status);
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw await readError(response);
  try {
    return await response.json();
  } catch {
    throw new ScrapeApiError("The server response was not valid JSON.", "UNEXPECTED_ERROR", 500);
  }
}

export interface SubmitScrapeBody {
  url: string;
  mode: ScrapeMode;
  settings: Record<string, unknown>;
}

export async function submitScrape(body: SubmitScrapeBody, idempotencyKey: string) {
  const response = await fetch("/api/scrape", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  });
  return readJson(response);
}

export async function fetchScrapeStatus(scrapeId: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`/api/scrape/${encodeURIComponent(scrapeId)}`, {
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  return readJson(response);
}

export async function retryScrape(scrapeId: string): Promise<unknown> {
  const response = await fetch(`/api/scrape/${encodeURIComponent(scrapeId)}/retry`, {
    method: "POST",
  });
  return readJson(response);
}

export async function retryScrapeEnrichment(scrapeId: string): Promise<unknown> {
  const response = await fetch(`/api/scrape/${encodeURIComponent(scrapeId)}/enrich`, {
    method: "POST",
  });
  return readJson(response);
}

export async function fetchCrawlPage(scrapeId: string, pageId: string): Promise<unknown> {
  const response = await fetch(
    `/api/scrape/${encodeURIComponent(scrapeId)}/page/${encodeURIComponent(pageId)}`,
    { headers: { Accept: "application/json" } },
  );
  return readJson(response);
}

export async function fetchCrawlPages(scrapeId: string): Promise<unknown> {
  const response = await fetch(`/api/scrape/${encodeURIComponent(scrapeId)}/pages`, {
    headers: { Accept: "application/json" },
  });
  return readJson(response);
}
