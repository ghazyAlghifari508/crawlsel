import { eq } from "drizzle-orm";
import { adminAuditLogs, type TemplateArtifactRow, type TemplateRow, templates } from "~/db/schema";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import {
  readTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import { TemplateError, templateNotFound } from "~/features/templates/services/errors";
import {
  evaluatePublication,
  nextTemplateState,
  type PublicationAction,
  type PublicationValidators,
} from "~/features/templates/services/publication";
import {
  assertExpectedUpdatedAt,
  listActiveArtifacts,
  lockTemplate,
  withArtifacts,
} from "~/features/templates/services/records";
import type { AdminTemplate, TemplateStatusInput } from "~/features/templates/types/admin";

export interface TemplateLifecycleDeps extends TemplateStorageDeps {
  validators: PublicationValidators;
}

const ACTION_TERMS = {
  publish: { audit: "template_publish", past: "published" },
  unpublish: { audit: "template_unpublish", past: "unpublished" },
  delete: { audit: "template_delete", past: "deleted" },
} as const;

function requireTransition(template: TemplateRow, action: PublicationAction) {
  const next = nextTemplateState(template.status, action);
  if (!next) {
    const { past } = ACTION_TERMS[action];
    throw new TemplateError("INVALID_STATE", `A ${template.status} template cannot be ${past}.`);
  }
  return next;
}

/** Identifies exactly what was validated: the metadata revision and the files. */
function revisionOf(template: TemplateRow, artifacts: readonly TemplateArtifactRow[]): string {
  const files = artifacts.map((artifact) => artifact.id).sort();
  return [template.updatedAt.toISOString(), ...files].join("|");
}

/** Runs outside any lock because it reads storage; the result is rechecked. */
async function validateForPublication(
  deps: TemplateLifecycleDeps,
  templateId: string,
): Promise<string> {
  const [template] = await deps.db
    .select()
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();
  requireTransition(template, "publish");

  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const issues = await evaluatePublication({
    template,
    files: artifacts,
    read: (artifact) => readTemplateArtifact(deps.store, artifact),
    validators: deps.validators,
  });
  if (issues.length > 0) {
    throw new TemplateError(
      "PUBLICATION_BLOCKED",
      "This template is not ready to be published.",
      issues,
    );
  }
  return revisionOf(template, artifacts);
}

function changesFor(next: ReturnType<typeof requireTransition>) {
  if (next === "deleted") return { deletedAt: new Date() };
  return { status: next, publishedAt: next === "published" ? new Date() : null };
}

/** The only path that publishes, unpublishes or deletes a template. */
export async function changeTemplateStatus(
  deps: TemplateLifecycleDeps,
  viewer: TemplateViewer,
  templateId: string,
  input: TemplateStatusInput,
): Promise<AdminTemplate> {
  const actor = requireTemplateAdmin(viewer);
  const validated =
    input.action === "publish" ? await validateForPublication(deps, templateId) : null;

  const row = await deps.db.transaction(async (tx) => {
    const current = await lockTemplate(tx, templateId);
    assertExpectedUpdatedAt(current, input.expectedUpdatedAt);
    const next = requireTransition(current, input.action);
    if (
      validated &&
      validated !== revisionOf(current, await listActiveArtifacts(tx, [templateId]))
    ) {
      throw new TemplateError("INVALID_STATE", "The template changed while it was checked.");
    }
    const [updated] = await tx
      .update(templates)
      .set({ ...changesFor(next), updatedBy: actor.userId, updatedAt: new Date() })
      .where(eq(templates.id, templateId))
      .returning();
    await tx.insert(adminAuditLogs).values({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: ACTION_TERMS[input.action].audit,
      reason: input.reason ?? `${current.slug}: ${input.action}`,
      metadata: { templateId, slug: current.slug },
    });
    return updated;
  });

  const [template] = await withArtifacts(deps.db, row ? [row] : []);
  if (!template) throw new TemplateError("STORAGE_FAILED", "The status could not be saved.");
  return template;
}
