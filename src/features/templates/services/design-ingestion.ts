import { eq } from "drizzle-orm";
import { z } from "zod";
import { templates } from "~/db/schema";
import { type DesignLanguage, designLanguageSchema } from "~/features/scrape/types/design-language";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import { validateTemplateArtifact } from "~/features/templates/services/artifact-rules";
import {
  readTemplateArtifact,
  storeTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import { TemplateError, templateNotFound } from "~/features/templates/services/errors";
import {
  assertEditable,
  listActiveArtifacts,
  toAdminArtifact,
} from "~/features/templates/services/records";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import {
  type TemplateDesignData,
  type TemplateDesignDataV2,
  templateDesignDataSchema,
} from "~/features/templates/types/design-data";
import {
  type AdminDesignReviewSummary,
  designReviewOverridesSchema,
} from "~/features/templates/types/design-review";
import { adaptCanonicalDesignLanguage } from "./design-canonical-adapter";
import { DESIGN_MD_PARSER_VERSION } from "./design-parser/constants";
import { parseTemplateDesignMarkdown } from "./design-parser/parse-design-md";
import { MarkdownInputError, validateMarkdownInput } from "./design-parser/validate-input";
import { buildAdminDesignReviewSummary, mergeReviewOnReprocess } from "./design-review-summary";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export interface IngestDesignMarkdownInput {
  body: Uint8Array;
  contentType: string;
  origin?: "authored" | "parsed" | "extraction";
  /** Pre-validated Crawlsel canonical model; when supplied, skips reparsing. */
  canonicalLanguage?: DesignLanguage;
  sourceUrl?: string;
  capturedAt?: string;
  forceReprocess?: boolean;
}

export interface IngestDesignMarkdownResult {
  sourceArtifact: AdminTemplateArtifact;
  designDataArtifact: AdminTemplateArtifact;
  validationState: "valid" | "partial" | "failed";
  reusedExisting: boolean;
  sourceSha256: string;
}

const saveDesignReviewInputSchema = z.strictObject({
  overrides: designReviewOverridesSchema,
  notes: z.string().trim().min(1).max(4_000).optional(),
  preservedAcrossReprocess: z.boolean().default(true),
});

export type SaveDesignReviewInput = z.infer<typeof saveDesignReviewInputSchema>;

function mapInputError(error: unknown): never {
  if (error instanceof MarkdownInputError) {
    throw new TemplateError(
      error.code === "DOCUMENT_TOO_LARGE" ? "ARTIFACT_TOO_LARGE" : "ARTIFACT_INVALID",
      error.message,
      [],
      { cause: error },
    );
  }
  throw error;
}

async function readDesignData(
  deps: TemplateStorageDeps,
  templateId: string,
): Promise<{
  row: Awaited<ReturnType<typeof listActiveArtifacts>>[number];
  data: TemplateDesignData;
} | null> {
  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const dataRow = artifacts.find((item) => item.kind === "design_data");
  if (!dataRow) return null;
  try {
    const raw = JSON.parse(decoder.decode(await readTemplateArtifact(deps.store, dataRow)));
    const parsed = templateDesignDataSchema.safeParse(raw);
    return parsed.success ? { row: dataRow, data: parsed.data } : null;
  } catch {
    return null;
  }
}

function buildDerivedData(input: IngestDesignMarkdownInput): TemplateDesignDataV2 {
  if (input.canonicalLanguage !== undefined) {
    const validLang = designLanguageSchema.safeParse(input.canonicalLanguage);
    if (!validLang.success) {
      throw new TemplateError(
        "ARTIFACT_INVALID",
        "The supplied canonical design language is invalid.",
      );
    }
    return adaptCanonicalDesignLanguage({
      language: validLang.data,
      sourceBytes: input.body,
      sourceUrl: input.sourceUrl,
      capturedAt: input.capturedAt,
    });
  }
  try {
    return parseTemplateDesignMarkdown(input.body, {
      contentType: input.contentType,
      origin: input.origin ?? "parsed",
    }).data;
  } catch (error) {
    mapInputError(error);
  }
}

/**
 * Primary Templates DESIGN.md ingestion lifecycle:
 * validates input, checks idempotency, parses deterministically (or adapts a
 * verified canonical model), preserves admin review overrides, stores exact
 * original Markdown bytes, and persists the derived `design_data` v2 artifact.
 */
export async function ingestDesignMarkdown(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  input: IngestDesignMarkdownInput,
): Promise<IngestDesignMarkdownResult> {
  requireTemplateAdmin(viewer);
  const [template] = await deps.db
    .select()
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();
  assertEditable(template);
  if (template.type !== "design_md") {
    throw new TemplateError(
      "ARTIFACT_INVALID",
      "This artifact does not belong to this template type.",
    );
  }

  // Validate source bytes and content type before any persistence occurs.
  validateTemplateArtifact(template.type, {
    kind: "design_md",
    contentType: input.contentType,
    body: input.body,
  });
  let validatedSource: ReturnType<typeof validateMarkdownInput>;
  try {
    validatedSource = validateMarkdownInput({
      body: input.body,
      contentType: input.contentType,
    });
  } catch (error) {
    mapInputError(error);
  }

  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const existingMd = artifacts.find((item) => item.kind === "design_md");
  const existingData = await readDesignData(deps, templateId);
  const expectedParserVersion =
    input.canonicalLanguage !== undefined
      ? `${DESIGN_MD_PARSER_VERSION}+canonical`
      : DESIGN_MD_PARSER_VERSION;

  // Idempotency: avoid duplicate artifacts when source hash and parser version match.
  if (
    !input.forceReprocess &&
    existingMd &&
    existingMd.sha256 === validatedSource.sha256 &&
    existingData?.data.schemaVersion === 2 &&
    existingData.data.source.sha256 === validatedSource.sha256 &&
    existingData.data.parsing.parserVersion === expectedParserVersion
  ) {
    return {
      sourceArtifact: toAdminArtifact(existingMd),
      designDataArtifact: toAdminArtifact(existingData.row),
      validationState: existingData.data.parsing.validationState,
      reusedExisting: true,
      sourceSha256: validatedSource.sha256,
    };
  }

  // Parse and validate derived representation BEFORE mutating stored artifacts.
  const rawDerived = buildDerivedData(input);
  const previousReview =
    existingData?.data.schemaVersion === 2 ? existingData.data.review : undefined;
  const derived = mergeReviewOnReprocess(previousReview, rawDerived);
  const derivedBytes = encoder.encode(JSON.stringify(derived));
  validateTemplateArtifact(template.type, {
    kind: "design_data",
    contentType: "application/json",
    body: derivedBytes,
  });

  // Preserve unmodified original Markdown bytes first; keep prior data untouched on failure.
  const sourceArtifact =
    existingMd && existingMd.sha256 === validatedSource.sha256
      ? toAdminArtifact(existingMd)
      : await storeTemplateArtifact(deps, viewer, templateId, {
          kind: "design_md",
          contentType: input.contentType,
          body: input.body,
        });

  const designDataArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
    kind: "design_data",
    contentType: "application/json",
    body: derivedBytes,
  });

  return {
    sourceArtifact,
    designDataArtifact,
    validationState: derived.parsing.validationState,
    reusedExisting: false,
    sourceSha256: validatedSource.sha256,
  };
}

/**
 * Reprocesses the active original DESIGN.md artifact without modifying its bytes.
 * Preserves applicable admin review overrides and leaves previous active
 * `design_data` untouched if parsing or storage fails.
 */
export async function reprocessTemplateDesign(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  options: { force?: boolean } = {},
): Promise<IngestDesignMarkdownResult> {
  requireTemplateAdmin(viewer);
  const [template] = await deps.db
    .select()
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();
  assertEditable(template);
  if (template.type !== "design_md") {
    throw new TemplateError("INVALID_REQUEST", "Only DESIGN.md templates can be reprocessed.");
  }

  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const existingMd = artifacts.find((item) => item.kind === "design_md");
  if (!existingMd) {
    throw new TemplateError("NOT_FOUND", "No active DESIGN.md source artifact exists.");
  }

  const sourceBytes = await readTemplateArtifact(deps.store, existingMd);
  return ingestDesignMarkdown(deps, viewer, templateId, {
    body: sourceBytes,
    contentType: existingMd.contentType,
    forceReprocess: options.force ?? true,
  });
}

/** Returns administrative parsing diagnostics, conflicts, and review state. */
export async function getAdminDesignReview(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
): Promise<AdminDesignReviewSummary> {
  requireTemplateAdmin(viewer);
  const [template] = await deps.db
    .select({
      id: templates.id,
      slug: templates.slug,
      type: templates.type,
      deletedAt: templates.deletedAt,
    })
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();
  if (template.type !== "design_md") {
    throw new TemplateError(
      "INVALID_REQUEST",
      "Design review applies only to DESIGN.md templates.",
    );
  }
  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const sourceArtifact = artifacts.find((item) => item.kind === "design_md") ?? null;
  const existingData = await readDesignData(deps, templateId);
  return buildAdminDesignReviewSummary(template, sourceArtifact, existingData?.data ?? null);
}

/**
 * Records administrator presentation overrides and conflict resolutions inside
 * a new versioned `design_data` artifact. Never mutates original Markdown or
 * original extracted fields.
 */
export async function saveTemplateDesignReview(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  rawInput: SaveDesignReviewInput,
): Promise<AdminDesignReviewSummary> {
  const actor = requireTemplateAdmin(viewer);
  const parsedInput = saveDesignReviewInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    throw new TemplateError("INVALID_REQUEST", "Invalid design review payload.");
  }

  const [template] = await deps.db
    .select()
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();
  assertEditable(template);
  if (template.type !== "design_md") {
    throw new TemplateError(
      "INVALID_REQUEST",
      "Design review applies only to DESIGN.md templates.",
    );
  }

  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const sourceArtifact = artifacts.find((item) => item.kind === "design_md") ?? null;
  const existingData = await readDesignData(deps, templateId);
  if (existingData?.data.schemaVersion !== 2) {
    throw new TemplateError(
      "INVALID_STATE",
      "Parse the DESIGN.md document before saving design review overrides.",
    );
  }

  const resolvedSet = new Set(parsedInput.data.overrides.resolvedConflictIds ?? []);
  const updated: TemplateDesignDataV2 = {
    ...existingData.data,
    parsing: {
      ...existingData.data.parsing,
      conflicts: existingData.data.parsing.conflicts.map((conflict) => ({
        ...conflict,
        resolutionStatus: resolvedSet.has(conflict.id) ? "admin_resolved" : "unresolved",
      })),
    },
    review: {
      reviewedAt: new Date().toISOString(),
      reviewedBy: actor.userId,
      ...(parsedInput.data.notes ? { notes: parsedInput.data.notes } : {}),
      baseSourceSha256: existingData.data.source.sha256,
      baseParserVersion: existingData.data.parsing.parserVersion,
      preservedAcrossReprocess: parsedInput.data.preservedAcrossReprocess,
      overrides: parsedInput.data.overrides,
    },
  };

  const bytes = encoder.encode(JSON.stringify(updated));
  await storeTemplateArtifact(deps, viewer, templateId, {
    kind: "design_data",
    contentType: "application/json",
    body: bytes,
  });

  // Verify the saved artifact matches active source hash cleanly.
  const actualSha = sourceArtifact ? sourceArtifact.sha256 : null;
  return buildAdminDesignReviewSummary(template, actualSha ? { sha256: actualSha } : null, updated);
}
