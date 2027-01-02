import type { TemplateRow } from "~/db/schema";
import { validateDesignMdTemplate } from "~/features/templates/services/design-validator";
import type { PublicationIssue } from "~/features/templates/services/errors";
import { templateDesignDataSchema } from "~/features/templates/types/design-data";
import type {
  TemplateArtifactKind,
  TemplateStatus,
  TemplateType,
} from "~/features/templates/types/template";
import { isZipArchive } from "./artifact-rules";
import { validateHtmlTemplate } from "./html-preview";

export type PublicationAction = "publish" | "unpublish" | "delete";

const TRANSITIONS: Record<
  PublicationAction,
  Partial<Record<TemplateStatus, TemplateStatus | "deleted">>
> = {
  publish: { draft: "published", unpublished: "published" },
  unpublish: { published: "unpublished" },
  delete: { draft: "deleted", unpublished: "deleted" },
};

/** The state an action leads to, or `null` when the lifecycle forbids it. */
export function nextTemplateState(
  current: TemplateStatus,
  action: PublicationAction,
): TemplateStatus | "deleted" | null {
  return TRANSITIONS[action][current] ?? null;
}

const REQUIRED_ARTIFACTS: Record<TemplateType, readonly TemplateArtifactKind[]> = {
  design_md: ["design_md", "design_data", "thumbnail"],
  html: ["html_source", "html_preview", "thumbnail"],
};

interface PublicationContext {
  template: TemplateRow;
  /** Integrity-verified bytes of every required artifact. */
  artifacts: ReadonlyMap<TemplateArtifactKind, Uint8Array>;
}

type TemplateContentValidator = (context: PublicationContext) => Promise<PublicationIssue[]>;

export type PublicationValidators = Partial<Record<TemplateType, TemplateContentValidator>>;

/**
 * Content validators by template type. TPL-03 registers `design_md` (Markdown
 * parsing and source-hash freshness); HTML validates the stored preview.
 */
export const PUBLICATION_VALIDATORS: PublicationValidators = {
  design_md: validateDesignMdTemplate,
  html: validateHtmlTemplate,
};

function issue(code: string, message: string): PublicationIssue {
  return { code, message };
}

function metadataIssues(template: TemplateRow): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  if (!template.shortDescription?.trim()) {
    issues.push(issue("MISSING_SHORT_DESCRIPTION", "Add a short description."));
  }
  if (!template.category) issues.push(issue("MISSING_CATEGORY", "Choose a category."));
  if (!template.licenseId?.trim()) issues.push(issue("MISSING_LICENSE", "Record the license."));
  if (template.redistribution !== "permitted") {
    issues.push(issue("REDISTRIBUTION_NOT_PERMITTED", "Redistribution must be permitted."));
  } else if (!template.redistributionNote?.trim()) {
    issues.push(
      issue("MISSING_REDISTRIBUTION_EVIDENCE", "Record why redistribution is permitted."),
    );
  }
  return issues;
}

function designDataIssues(body: Uint8Array): PublicationIssue[] {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
    if (templateDesignDataSchema.safeParse(parsed).success) return [];
  } catch {
    // Not UTF-8 JSON; reported below like any other contract violation.
  }
  return [issue("DESIGN_DATA_INVALID", "Structured design data does not match its contract.")];
}

async function contentIssues(
  context: PublicationContext,
  validator: TemplateContentValidator | undefined,
): Promise<PublicationIssue[]> {
  if (!validator) {
    return [issue("VALIDATOR_UNAVAILABLE", "Content validation for this type is not available.")];
  }
  try {
    return await validator(context);
  } catch {
    return [issue("VALIDATOR_FAILED", "Content validation could not be completed.")];
  }
}

/** Every reason a template cannot be published now; empty means it can. */
export async function evaluatePublication<T extends { kind: TemplateArtifactKind }>(input: {
  template: TemplateRow;
  files: readonly T[];
  read: (file: T) => Promise<Uint8Array>;
  validators: PublicationValidators;
}): Promise<PublicationIssue[]> {
  const { template, files } = input;
  const required = REQUIRED_ARTIFACTS[template.type];
  const missing = required.filter((kind) => !files.some((file) => file.kind === kind));
  const issues = [
    ...metadataIssues(template),
    ...missing.map((kind) =>
      issue(`MISSING_${kind.toUpperCase()}`, `Upload the ${kind} artifact.`),
    ),
  ];
  if (missing.length > 0) return issues;

  // Optional files are read too: a published template offers no broken download.
  const artifacts = new Map<TemplateArtifactKind, Uint8Array>();
  try {
    for (const file of files) {
      const body = await input.read(file);
      if (file.kind === "html_package" && !isZipArchive(body))
        return [
          ...issues,
          issue("HTML_PACKAGE_INVALID", "The downloadable ZIP archive is invalid."),
        ];
      if (required.includes(file.kind)) artifacts.set(file.kind, body);
    }
  } catch {
    return [...issues, issue("ARTIFACT_UNREADABLE", "A template file could not be read.")];
  }

  const designData = artifacts.get("design_data");
  const dataIssues = designData ? designDataIssues(designData) : [];
  if (dataIssues.length > 0) return [...issues, ...dataIssues];

  return [
    ...issues,
    ...(await contentIssues({ template, artifacts }, input.validators[template.type])),
  ];
}
