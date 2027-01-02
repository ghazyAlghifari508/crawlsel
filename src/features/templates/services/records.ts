import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type TemplateArtifactRow,
  type TemplateRow,
  templateArtifacts,
  templates,
} from "~/db/schema";
import { TemplateError, templateNotFound } from "~/features/templates/services/errors";
import type { AdminTemplate, AdminTemplateArtifact } from "~/features/templates/types/admin";

export type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Row lock that serializes every write to one template. */
export async function lockTemplate(tx: DbTransaction, templateId: string): Promise<TemplateRow> {
  const [row] = await tx.select().from(templates).where(eq(templates.id, templateId)).for("update");
  if (!row || row.deletedAt) throw templateNotFound();
  return row;
}

/** Published content is immutable: what was validated is what gets served. */
export function assertEditable(template: TemplateRow): void {
  if (template.status === "published") {
    throw new TemplateError("INVALID_STATE", "Unpublish the template before changing it.");
  }
}

/** Optimistic concurrency guard: rejects stale form submissions. */
export function assertExpectedUpdatedAt(
  template: Pick<TemplateRow, "updatedAt">,
  expectedUpdatedAt?: string,
): void {
  if (!expectedUpdatedAt) return;
  const expectedMs = Date.parse(expectedUpdatedAt);
  if (!Number.isFinite(expectedMs) || template.updatedAt.getTime() !== expectedMs) {
    throw new TemplateError(
      "INVALID_STATE",
      "This template was updated elsewhere. Reload before saving again.",
    );
  }
}

export async function listActiveArtifacts(
  db: Database | DbTransaction,
  templateIds: string[],
): Promise<TemplateArtifactRow[]> {
  if (templateIds.length === 0) return [];
  return db
    .select()
    .from(templateArtifacts)
    .where(
      and(
        inArray(templateArtifacts.templateId, templateIds),
        eq(templateArtifacts.status, "active"),
      ),
    )
    .orderBy(asc(templateArtifacts.kind), asc(templateArtifacts.path));
}

export function toAdminArtifact(row: TemplateArtifactRow): AdminTemplateArtifact {
  const { id, kind, path, contentType, byteLength, sha256, version, width, height } = row;
  return {
    id,
    kind,
    path,
    contentType,
    byteLength,
    sha256,
    version,
    width,
    height,
    createdAt: row.createdAt,
  };
}

export async function withArtifacts(
  db: Database,
  rows: readonly TemplateRow[],
): Promise<AdminTemplate[]> {
  const artifacts = await listActiveArtifacts(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    ...row,
    artifacts: artifacts.filter((item) => item.templateId === row.id).map(toAdminArtifact),
  }));
}
