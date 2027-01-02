import { z } from "zod";
import type { AdminTemplateEditorData } from "~/features/templates/services/admin-workspace";
import type { PublicationIssue } from "~/features/templates/services/errors";
import type {
  AdminTemplate,
  AdminTemplateArtifact,
  TemplateDraftInput,
  TemplateStatusInput,
  TemplateUpdateInput,
} from "~/features/templates/types/admin";
import type {
  AdminDesignReviewSummary,
  DesignReviewOverrides,
} from "~/features/templates/types/design-review";
import type { TemplateArtifactKind } from "~/features/templates/types/template";

const errorPayloadSchema = z.object({
  error: z.string().optional(),
  code: z.string().optional(),
  issues: z.array(z.object({ code: z.string(), message: z.string() })).optional(),
});

export class TemplateAdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly issues: PublicationIssue[] = [],
  ) {
    super(message);
    this.name = "TemplateAdminApiError";
  }
}

async function readApiResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json()) as T; // cast boundary: internal admin HTTP JSON response
  }
  let message = `Request failed (${response.status}).`;
  let code = "REQUEST_FAILED";
  let issues: PublicationIssue[] = [];
  try {
    const parsed = errorPayloadSchema.safeParse(await response.json());
    if (parsed.success) {
      if (parsed.data.error) message = parsed.data.error;
      if (parsed.data.code) code = parsed.data.code;
      if (parsed.data.issues) issues = parsed.data.issues;
    }
  } catch {
    // Non-JSON error body; keep status-based fallback message.
  }
  throw new TemplateAdminApiError(message, response.status, code, issues);
}

const jsonHeaders = { "content-type": "application/json" };

export async function apiFetchAdminTemplate(templateId: string): Promise<AdminTemplateEditorData> {
  const response = await fetch(`/api/admin/templates/${encodeURIComponent(templateId)}`, {
    credentials: "same-origin",
  });
  return readApiResponse<AdminTemplateEditorData>(response);
}

export async function apiCreateTemplateDraft(input: TemplateDraftInput): Promise<AdminTemplate> {
  const response = await fetch("/api/admin/templates", {
    method: "POST",
    credentials: "same-origin",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  return readApiResponse<AdminTemplate>(response);
}

export async function apiUpdateTemplate(
  templateId: string,
  input: TemplateUpdateInput,
): Promise<AdminTemplate> {
  const response = await fetch(`/api/admin/templates/${encodeURIComponent(templateId)}`, {
    method: "POST",
    credentials: "same-origin",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  return readApiResponse<AdminTemplate>(response);
}

export async function apiChangeTemplateStatus(
  templateId: string,
  input: TemplateStatusInput,
): Promise<AdminTemplate> {
  const response = await fetch(`/api/admin/templates/${encodeURIComponent(templateId)}/status`, {
    method: "POST",
    credentials: "same-origin",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  return readApiResponse<AdminTemplate>(response);
}

export async function apiUploadTemplateArtifact(
  templateId: string,
  options: {
    kind: TemplateArtifactKind;
    body: Blob | Uint8Array;
    contentType: string;
    path?: string;
    entryPath?: string;
    expectedUpdatedAt?: string;
  },
): Promise<AdminTemplateArtifact> {
  const params = new URLSearchParams({ kind: options.kind });
  if (options.path) params.set("path", options.path);
  if (options.entryPath) params.set("entryPath", options.entryPath);
  if (options.expectedUpdatedAt) params.set("expectedUpdatedAt", options.expectedUpdatedAt);
  const body: BodyInit = options.body instanceof Blob ? options.body : new Uint8Array(options.body);
  const response = await fetch(
    `/api/admin/templates/${encodeURIComponent(templateId)}/artifacts?${params.toString()}`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": options.contentType },
      body,
    },
  );
  return readApiResponse<AdminTemplateArtifact>(response);
}

export async function apiRemoveTemplateArtifact(
  templateId: string,
  input: { kind: TemplateArtifactKind; path?: string; expectedUpdatedAt?: string },
): Promise<{ removedCount: number; updatedAt: string }> {
  const response = await fetch(
    `/api/admin/templates/${encodeURIComponent(templateId)}/artifacts/remove`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: jsonHeaders,
      body: JSON.stringify(input),
    },
  );
  return readApiResponse<{ removedCount: number; updatedAt: string }>(response);
}

export async function apiSelectHtmlEntry(
  templateId: string,
  entryPath: string,
  expectedUpdatedAt?: string,
): Promise<{ entryPath: string }> {
  const response = await fetch(
    `/api/admin/templates/${encodeURIComponent(templateId)}/html-entry`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: jsonHeaders,
      body: JSON.stringify({
        entryPath,
        ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
      }),
    },
  );
  return readApiResponse<{ entryPath: string }>(response);
}

export async function apiReprocessDesign(templateId: string): Promise<void> {
  const response = await fetch(
    `/api/admin/templates/${encodeURIComponent(templateId)}/design-review`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: jsonHeaders,
      body: JSON.stringify({ action: "reprocess", force: true }),
    },
  );
  await readApiResponse<unknown>(response);
}

export async function apiSaveDesignReview(
  templateId: string,
  overrides: DesignReviewOverrides,
  notes?: string,
): Promise<AdminDesignReviewSummary> {
  const response = await fetch(
    `/api/admin/templates/${encodeURIComponent(templateId)}/design-review`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: jsonHeaders,
      body: JSON.stringify({
        action: "save",
        overrides,
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
        preservedAcrossReprocess: true,
      }),
    },
  );
  return readApiResponse<AdminDesignReviewSummary>(response);
}
