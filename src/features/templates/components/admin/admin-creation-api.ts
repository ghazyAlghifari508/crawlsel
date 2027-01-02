import type {
  EligibleExtractionPage,
  EligibleExtractionPreview,
  ExtractionFilterType,
  ExtractTemplateInput,
  ImportFromExtractionInput,
  TemplateCreationIntentDetail,
  TemplateCreationIntentSummary,
  TemplateCreationMeta,
} from "~/features/templates/types/creation";
import { TemplateAdminApiError } from "./admin-template-api";

async function readCreationJson<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json()) as T; // cast boundary: internal admin HTTP JSON response
  }
  let message = `Request failed (${response.status}).`;
  let code = "REQUEST_FAILED";
  try {
    const data: unknown = await response.json();
    if (typeof data === "object" && data !== null) {
      if ("error" in data && typeof data.error === "string") message = data.error;
      if ("code" in data && typeof data.code === "string") code = data.code;
    }
  } catch {
    // Keep status fallback when response is not JSON.
  }
  throw new TemplateAdminApiError(message, response.status, code);
}

const jsonHeaders = { "content-type": "application/json" };

export async function apiListEligibleExtractions(query: {
  type: ExtractionFilterType;
  search?: string;
  page: number;
  pageSize?: number;
}): Promise<EligibleExtractionPage> {
  const params = new URLSearchParams({
    type: query.type,
    page: String(query.page),
    pageSize: String(query.pageSize ?? 8),
  });
  const cleanSearch = query.search?.trim();
  if (cleanSearch) params.set("search", cleanSearch);
  const response = await fetch(`/api/admin/templates/extractions?${params.toString()}`, {
    credentials: "same-origin",
  });
  return readCreationJson<EligibleExtractionPage>(response);
}

export async function apiPreviewEligibleExtraction(
  scrapeId: string,
): Promise<EligibleExtractionPreview> {
  const response = await fetch(`/api/admin/templates/extractions/${encodeURIComponent(scrapeId)}`, {
    credentials: "same-origin",
  });
  return readCreationJson<EligibleExtractionPreview>(response);
}

export async function apiGetTemplateCreationMeta(): Promise<TemplateCreationMeta> {
  const response = await fetch("/api/admin/templates/creation/meta", {
    credentials: "same-origin",
  });
  return readCreationJson<TemplateCreationMeta>(response);
}

export async function apiImportFromExtraction(
  input: ImportFromExtractionInput,
): Promise<TemplateCreationIntentDetail> {
  const response = await fetch("/api/admin/templates/creation/import", {
    method: "POST",
    credentials: "same-origin",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  return readCreationJson<TemplateCreationIntentDetail>(response);
}

export async function apiStartTemplateExtraction(
  input: ExtractTemplateInput,
): Promise<TemplateCreationIntentDetail> {
  const response = await fetch("/api/admin/templates/creation/extract", {
    method: "POST",
    credentials: "same-origin",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  return readCreationJson<TemplateCreationIntentDetail>(response);
}

export async function apiListActiveTemplateCreations(): Promise<TemplateCreationIntentSummary[]> {
  const response = await fetch("/api/admin/templates/creation/intents", {
    credentials: "same-origin",
  });
  const data = await readCreationJson<{ items: TemplateCreationIntentSummary[] }>(response);
  return data.items;
}

export async function apiGetTemplateCreationIntent(
  intentId: string,
): Promise<TemplateCreationIntentDetail> {
  const response = await fetch(
    `/api/admin/templates/creation/intents/${encodeURIComponent(intentId)}`,
    { credentials: "same-origin" },
  );
  return readCreationJson<TemplateCreationIntentDetail>(response);
}

export async function apiRetryTemplateIngestion(
  intentId: string,
): Promise<TemplateCreationIntentDetail> {
  const response = await fetch(
    `/api/admin/templates/creation/intents/${encodeURIComponent(intentId)}/retry-ingestion`,
    { method: "POST", credentials: "same-origin" },
  );
  return readCreationJson<TemplateCreationIntentDetail>(response);
}

export async function apiRetryTemplateExtraction(
  intentId: string,
): Promise<TemplateCreationIntentDetail> {
  const response = await fetch(
    `/api/admin/templates/creation/intents/${encodeURIComponent(intentId)}/retry-extraction`,
    { method: "POST", credentials: "same-origin" },
  );
  return readCreationJson<TemplateCreationIntentDetail>(response);
}

export function createClientIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${rand}`.slice(0, 100);
}
