import { z } from "zod";
import { apiJsonResponse, readJsonBody } from "~/features/scrape/services/http/errors";
import { requireTemplateAdmin } from "~/features/templates/services/access";
import {
  createTemplateDraft,
  listTemplatesForAdmin,
  updateTemplate,
} from "~/features/templates/services/admin";
import { getTemplateForAdmin } from "~/features/templates/services/admin-workspace";
import { TEMPLATE_ARTIFACT_RULES } from "~/features/templates/services/artifact-rules";
import {
  reprocessTemplateDesign,
  saveTemplateDesignReview,
} from "~/features/templates/services/design-ingestion";
import { TemplateError } from "~/features/templates/services/errors";
import { selectHtmlArchiveEntry } from "~/features/templates/services/html-ingestion";
import { type TemplateHttpDeps, templateErrorResponse } from "~/features/templates/services/http";
import {
  ingestTemplateResource,
  removeTemplateArtifact,
  type TemplateResourceInput,
} from "~/features/templates/services/ingestion";
import {
  changeTemplateStatus,
  type TemplateLifecycleDeps,
} from "~/features/templates/services/lifecycle";
import {
  artifactRemoveSchema,
  designReviewActionSchema,
  htmlEntrySelectSchema,
  parseAdminListQuery,
  templateDraftSchema,
  templateStatusSchema,
  templateUpdateSchema,
} from "~/features/templates/types/admin";
import { searchParamsRecord } from "~/features/templates/types/catalog";
import { TEMPLATE_ARTIFACT_KINDS, TEMPLATE_LIMITS } from "~/features/templates/types/template";

export type TemplateAdminHttpDeps = TemplateHttpDeps & TemplateLifecycleDeps;

const JSON_BODY_BYTES = 32 * 1024;
const REVIEW_JSON_BODY_BYTES = 256 * 1024;

const uploadQuerySchema = z.strictObject({
  kind: z.enum(TEMPLATE_ARTIFACT_KINDS),
  path: z.string().max(TEMPLATE_LIMITS.assetPathChars).optional(),
  entryPath: z.string().trim().min(1).max(TEMPLATE_LIMITS.assetPathChars).optional(),
  expectedUpdatedAt: z.iso.datetime().optional(),
});

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue?.path.join(".") || "request";
  throw new TemplateError("INVALID_REQUEST", `${field}: ${issue?.message ?? "Invalid value."}`);
}

async function readCappedBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const tooLarge = () =>
    new TemplateError("ARTIFACT_TOO_LARGE", "The file exceeds its size limit.");
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks);
}

/** Rejects a non-administrator before any query string or body is looked at. */
async function asAdmin(
  deps: TemplateAdminHttpDeps,
  handler: (viewer: ReturnType<typeof requireTemplateAdmin>) => Promise<Response>,
): Promise<Response> {
  try {
    return await handler(requireTemplateAdmin(await deps.resolveViewer()));
  } catch (error) {
    return templateErrorResponse(error);
  }
}

export function handleAdminListRequest(request: Request, deps: TemplateAdminHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    const query = parseAdminListQuery(new URL(request.url).searchParams);
    return apiJsonResponse(await listTemplatesForAdmin(deps.db, viewer, query));
  });
}

export function handleAdminGetRequest(templateId: string, deps: TemplateAdminHttpDeps) {
  return asAdmin(deps, async (viewer) =>
    apiJsonResponse(await getTemplateForAdmin(deps, viewer, templateId)),
  );
}

export function handleAdminCreateRequest(request: Request, deps: TemplateAdminHttpDeps) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(templateDraftSchema, await readJsonBody(request, JSON_BODY_BYTES));
    return apiJsonResponse(await createTemplateDraft(deps.db, viewer, input), 201);
  });
}

export function handleAdminUpdateRequest(
  templateId: string,
  request: Request,
  deps: TemplateAdminHttpDeps,
) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(templateUpdateSchema, await readJsonBody(request, JSON_BODY_BYTES));
    return apiJsonResponse(await updateTemplate(deps.db, viewer, templateId, input));
  });
}

export function handleAdminStatusRequest(
  templateId: string,
  request: Request,
  deps: TemplateAdminHttpDeps,
) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(templateStatusSchema, await readJsonBody(request, JSON_BODY_BYTES));
    return apiJsonResponse(await changeTemplateStatus(deps, viewer, templateId, input));
  });
}

export function handleAdminRemoveArtifactRequest(
  templateId: string,
  request: Request,
  deps: TemplateAdminHttpDeps,
) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(artifactRemoveSchema, await readJsonBody(request, JSON_BODY_BYTES));
    return apiJsonResponse(await removeTemplateArtifact(deps, viewer, templateId, input));
  });
}

export function handleAdminHtmlEntryRequest(
  templateId: string,
  request: Request,
  deps: TemplateAdminHttpDeps,
) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(htmlEntrySelectSchema, await readJsonBody(request, JSON_BODY_BYTES));
    return apiJsonResponse(
      await selectHtmlArchiveEntry(
        deps,
        viewer,
        templateId,
        input.entryPath,
        input.expectedUpdatedAt,
      ),
    );
  });
}

export function handleAdminDesignReviewRequest(
  templateId: string,
  request: Request,
  deps: TemplateAdminHttpDeps,
) {
  return asAdmin(deps, async (viewer) => {
    const input = parse(
      designReviewActionSchema,
      await readJsonBody(request, REVIEW_JSON_BODY_BYTES),
    );
    if (input.action === "reprocess") {
      return apiJsonResponse(
        await reprocessTemplateDesign(deps, viewer, templateId, { force: input.force ?? true }),
      );
    }
    return apiJsonResponse(
      await saveTemplateDesignReview(deps, viewer, templateId, {
        overrides: input.overrides,
        notes: input.notes,
        preservedAcrossReprocess: input.preservedAcrossReprocess,
      }),
    );
  });
}

function buildResourceInput(
  query: z.infer<typeof uploadQuerySchema>,
  body: Uint8Array,
  contentType: string,
): TemplateResourceInput {
  if (query.kind === "design_md") {
    if (query.path) {
      throw new TemplateError("ARTIFACT_INVALID", "Only supporting assets take a path.");
    }
    return { kind: "design_md", body, contentType };
  }
  if (query.kind === "html_source") {
    if (query.path) {
      throw new TemplateError("ARTIFACT_INVALID", "Only supporting assets take a path.");
    }
    return {
      kind: "html_source",
      body,
      contentType,
      ...(query.expectedUpdatedAt ? { expectedUpdatedAt: query.expectedUpdatedAt } : {}),
    };
  }
  if (query.kind === "html_package") {
    if (query.path) {
      throw new TemplateError("ARTIFACT_INVALID", "Only supporting assets take a path.");
    }
    return {
      kind: "html_package",
      body,
      contentType,
      ...(query.entryPath ? { entryPath: query.entryPath } : {}),
      ...(query.expectedUpdatedAt ? { expectedUpdatedAt: query.expectedUpdatedAt } : {}),
    };
  }
  if (query.kind === "asset") {
    if (!query.path) {
      throw new TemplateError("ARTIFACT_INVALID", "Supporting assets require a safe path.");
    }
    return { kind: "asset", body, contentType, path: query.path };
  }
  if (query.path) {
    throw new TemplateError("ARTIFACT_INVALID", "Only supporting assets take a path.");
  }
  return { kind: query.kind, body, contentType };
}

/** One file per request as the raw body; `Content-Type` declares its format. */
export function handleAdminUploadRequest(
  templateId: string,
  request: Request,
  deps: TemplateAdminHttpDeps,
) {
  return asAdmin(deps, async (viewer) => {
    const params = new URL(request.url).searchParams;
    const query = parse(uploadQuerySchema, searchParamsRecord(params));
    const body = await readCappedBody(request, TEMPLATE_ARTIFACT_RULES[query.kind].maxBytes);
    const contentType = request.headers.get("content-type") ?? "";
    const result = await ingestTemplateResource(
      deps,
      viewer,
      templateId,
      buildResourceInput(query, body, contentType),
    );
    const artifact =
      result.kind === "design_md" || result.kind === "html_source"
        ? result.sourceArtifact
        : result.kind === "html_package"
          ? result.packageArtifact
          : result.artifact;
    return apiJsonResponse(artifact, 201);
  });
}
