import { eq } from "drizzle-orm";
import { templates } from "~/db/schema";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import { readTemplateArtifact } from "~/features/templates/services/artifacts";
import { readActiveDesignData } from "~/features/templates/services/design-artifact-io";
import { projectTemplateDesignPresentation } from "~/features/templates/services/design-projection";
import { buildAdminDesignReviewSummary } from "~/features/templates/services/design-review-summary";
import { getTemplateDetail } from "~/features/templates/services/detail";
import {
  type PublicationIssue,
  TemplateError,
  templateNotFound,
} from "~/features/templates/services/errors";
import {
  buildHtmlArchiveSummary,
  type HtmlArchiveSummary,
} from "~/features/templates/services/html-archive";
import type { TemplateLifecycleDeps } from "~/features/templates/services/lifecycle";
import { evaluatePublication } from "~/features/templates/services/publication";
import { listActiveArtifacts, toAdminArtifact } from "~/features/templates/services/records";
import type { AdminTemplate } from "~/features/templates/types/admin";
import type { TemplateDesignData } from "~/features/templates/types/design-data";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import type { AdminDesignReviewSummary } from "~/features/templates/types/design-review";
import type { TemplateDetail } from "~/features/templates/types/detail";

export interface AdminTemplateEditorData {
  template: AdminTemplate;
  publicationIssues: PublicationIssue[];
  designReview: AdminDesignReviewSummary | null;
  archiveInfo: HtmlArchiveSummary | null;
  previewAvailable: boolean;
}

export interface AdminDesignReviewWorkspaceData {
  template: AdminTemplate;
  summary: AdminDesignReviewSummary;
  designData: TemplateDesignData | null;
  presentation: TemplateDesignPresentation | null;
  sourceMarkdown: string | null;
}

const utf8Decode = (bytes: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);

/** Loads an editable/viewable template together with real server-side publication checks. */
export async function getTemplateForAdmin(
  deps: TemplateLifecycleDeps,
  viewer: TemplateViewer,
  templateId: string,
): Promise<AdminTemplateEditorData> {
  requireTemplateAdmin(viewer);
  const [row] = await deps.db.select().from(templates).where(eq(templates.id, templateId)).limit(1);
  if (!row || row.deletedAt) throw templateNotFound();

  const artifacts = await listActiveArtifacts(deps.db, [row.id]);
  const publicationIssues = await evaluatePublication({
    template: row,
    files: artifacts,
    read: (file) => readTemplateArtifact(deps.store, file),
    validators: deps.validators,
  });

  let designReview: AdminDesignReviewSummary | null = null;
  let archiveInfo: HtmlArchiveSummary | null = null;

  if (row.type === "design_md") {
    const sourceArtifact = artifacts.find((a) => a.kind === "design_md") ?? null;
    const existingData = await readActiveDesignData(deps, row.id);
    designReview = buildAdminDesignReviewSummary(row, sourceArtifact, existingData?.data ?? null);
  } else {
    const pkg = artifacts.find((a) => a.kind === "html_package");
    const htmlSource = artifacts.find((a) => a.kind === "html_source");
    if (pkg) {
      try {
        const zipBytes = await readTemplateArtifact(deps.store, pkg);
        archiveInfo = buildHtmlArchiveSummary(zipBytes, htmlSource?.sha256 ?? null);
      } catch {
        archiveInfo = null;
      }
    }
  }

  return {
    template: { ...row, artifacts: artifacts.map(toAdminArtifact) },
    publicationIssues,
    designReview,
    archiveInfo,
    previewAvailable:
      row.type === "design_md"
        ? artifacts.some((a) => a.kind === "design_md")
        : artifacts.some((a) => a.kind === "html_preview"),
  };
}

/** Loads structured design data, admin diagnostics, and unmodified original Markdown for review. */
export async function getAdminDesignReviewWorkspace(
  deps: TemplateLifecycleDeps,
  viewer: TemplateViewer,
  templateId: string,
): Promise<AdminDesignReviewWorkspaceData> {
  requireTemplateAdmin(viewer);
  const [row] = await deps.db.select().from(templates).where(eq(templates.id, templateId)).limit(1);
  if (!row || row.deletedAt) throw templateNotFound();
  if (row.type !== "design_md") {
    throw new TemplateError(
      "INVALID_REQUEST",
      "Design review applies only to DESIGN.md templates.",
    );
  }

  const artifacts = await listActiveArtifacts(deps.db, [row.id]);
  const sourceArtifact = artifacts.find((a) => a.kind === "design_md") ?? null;
  const existingData = await readActiveDesignData(deps, row.id);
  const summary = buildAdminDesignReviewSummary(row, sourceArtifact, existingData?.data ?? null);

  let sourceMarkdown: string | null = null;
  if (sourceArtifact) {
    try {
      sourceMarkdown = utf8Decode(await readTemplateArtifact(deps.store, sourceArtifact));
    } catch {
      sourceMarkdown = null;
    }
  }

  const presentation = existingData
    ? projectTemplateDesignPresentation(existingData.data, {
        name: row.name,
        shortDescription: row.shortDescription,
        description: row.description,
      })
    : null;

  return {
    template: { ...row, artifacts: artifacts.map(toAdminArtifact) },
    summary,
    designData: existingData?.data ?? null,
    presentation,
    sourceMarkdown,
  };
}

/** Loads the exact TPL-04/TPL-05 detail payload for admin draft/unpublished/published preview. */
export async function getAdminTemplatePreviewDetail(
  deps: TemplateLifecycleDeps,
  viewer: TemplateViewer,
  templateId: string,
): Promise<{ template: AdminTemplate; detail: TemplateDetail }> {
  requireTemplateAdmin(viewer);
  const [row] = await deps.db.select().from(templates).where(eq(templates.id, templateId)).limit(1);
  if (!row || row.deletedAt) throw templateNotFound();
  const detail = await getTemplateDetail(deps, viewer, row.slug);
  const active = (await listActiveArtifacts(deps.db, [row.id])).map(toAdminArtifact);
  return { template: { ...row, artifacts: active }, detail };
}
