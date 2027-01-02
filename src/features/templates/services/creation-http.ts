import type { z } from "zod";
import { apiJsonResponse, readJsonBody } from "~/features/scrape/services/http/errors";
import { requireTemplateAdmin } from "~/features/templates/services/access";
import {
  getTemplateCreationIntentDetail,
  getTemplateCreationMeta,
  listActiveTemplateCreationIntents,
} from "~/features/templates/services/creation-queries";
import { TemplateError } from "~/features/templates/services/errors";
import {
  listEligibleExtractions,
  previewEligibleExtraction,
} from "~/features/templates/services/extraction-eligibility";
import {
  createTemplateFromExtraction,
  retryTemplateExtractionIntent,
  retryTemplateIngestionIntent,
  startTemplateExtraction,
} from "~/features/templates/services/extraction-ingestion";
import { type TemplateHttpDeps, templateErrorResponse } from "~/features/templates/services/http";
import { searchParamsRecord } from "~/features/templates/types/catalog";
import {
  eligibleExtractionListQuerySchema,
  extractTemplateSchema,
  importFromExtractionSchema,
} from "~/features/templates/types/creation";

const JSON_BODY_BYTES = 16 * 1024;

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue?.path.join(".") || "request";
  throw new TemplateError("INVALID_REQUEST", `${field}: ${issue?.message ?? "Invalid value."}`);
}

/** Rejects non-administrators before inspecting any query string or request body. */
async function asAdmin(
  deps: TemplateHttpDeps,
  handler: (viewer: ReturnType<typeof requireTemplateAdmin>) => Promise<Response>,
): Promise<Response> {
  try {
    return await handler(requireTemplateAdmin(await deps.resolveViewer()));
  } catch (error) {
    return templateErrorResponse(error);
  }
}

export function handleListEligibleExtractionsRequest(request: Request, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    const query = parse(
      eligibleExtractionListQuerySchema,
      searchParamsRecord(new URL(request.url).searchParams),
    );
    return apiJsonResponse(await listEligibleExtractions(deps.db, viewer, query));
  });
}

export function handlePreviewEligibleExtractionRequest(scrapeId: string, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) =>
    apiJsonResponse(await previewEligibleExtraction(deps, viewer, scrapeId)),
  );
}

export function handleGetTemplateCreationMetaRequest(deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) =>
    apiJsonResponse(await getTemplateCreationMeta(deps.db, viewer)),
  );
}

export function handleImportFromExtractionRequest(request: Request, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(importFromExtractionSchema, await readJsonBody(request, JSON_BODY_BYTES));
    const intent = await createTemplateFromExtraction(deps, viewer, input);
    const detail = await getTemplateCreationIntentDetail(deps.db, viewer, intent.id);
    return apiJsonResponse(detail, intent.status === "completed" ? 201 : 200);
  });
}

export function handleStartTemplateExtractionRequest(request: Request, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(extractTemplateSchema, await readJsonBody(request, JSON_BODY_BYTES));
    const intent = await startTemplateExtraction(deps.db, viewer, input);
    const detail = await getTemplateCreationIntentDetail(deps.db, viewer, intent.id);
    return apiJsonResponse(detail, 201);
  });
}

export function handleListActiveCreationsRequest(deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) =>
    apiJsonResponse({ items: await listActiveTemplateCreationIntents(deps.db, viewer) }),
  );
}

export function handleGetCreationIntentRequest(intentId: string, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) =>
    apiJsonResponse(await getTemplateCreationIntentDetail(deps.db, viewer, intentId)),
  );
}

export function handleRetryIngestionIntentRequest(intentId: string, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    await retryTemplateIngestionIntent(deps, viewer, intentId);
    const detail = await getTemplateCreationIntentDetail(deps.db, viewer, intentId);
    return apiJsonResponse(detail);
  });
}

export function handleRetryExtractionIntentRequest(intentId: string, deps: TemplateHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    await retryTemplateExtractionIntent(deps.db, viewer, intentId);
    const detail = await getTemplateCreationIntentDetail(deps.db, viewer, intentId);
    return apiJsonResponse(detail);
  });
}
