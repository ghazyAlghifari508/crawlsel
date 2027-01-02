import { and, count, desc, eq, ilike, isNull, or } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { scrapes, templates } from "~/db/schema";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import { TemplateError } from "~/features/templates/services/errors";
import {
  assertEditable,
  assertExpectedUpdatedAt,
  lockTemplate,
  withArtifacts,
} from "~/features/templates/services/records";
import type {
  AdminTemplate,
  AdminTemplatePage,
  TemplateAdminListQuery,
  TemplateDraftInput,
  TemplateUpdateInput,
} from "~/features/templates/types/admin";

const slugTaken = () => new TemplateError("SLUG_TAKEN", "That address is already in use.");

function isSlugConflict(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "constraint" in cause &&
    cause.constraint === "templates_slug_unique"
  );
}

/**
 * Provenance for TPL-07: only the administrator's own completed extraction may
 * be referenced. Nothing is copied, rerun or charged here.
 */
async function assertOwnedExtraction(db: Database, ownerId: string, scrapeId: string) {
  const [owned] = await db
    .select({ id: scrapes.id })
    .from(scrapes)
    .where(
      and(
        eq(scrapes.id, scrapeId),
        eq(scrapes.userId, ownerId),
        eq(scrapes.status, "completed"),
        isNull(scrapes.deletedAt),
      ),
    )
    .limit(1);
  if (!owned) throw new TemplateError("INVALID_REQUEST", "That extraction cannot be used.");
}

function matchesSearch(search: string) {
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return or(ilike(templates.name, pattern), ilike(templates.slug, pattern));
}

export async function createTemplateDraft(
  db: Database,
  viewer: TemplateViewer,
  input: TemplateDraftInput,
): Promise<AdminTemplate> {
  const actor = requireTemplateAdmin(viewer);
  if (input.sourceScrapeId) await assertOwnedExtraction(db, actor.userId, input.sourceScrapeId);
  const [row] = await db
    .insert(templates)
    .values({ ...input, createdBy: actor.userId, updatedBy: actor.userId })
    .onConflictDoNothing({ target: templates.slug })
    .returning();
  if (!row) throw slugTaken();
  return { ...row, artifacts: [] };
}

export async function updateTemplate(
  db: Database,
  viewer: TemplateViewer,
  templateId: string,
  input: TemplateUpdateInput,
): Promise<AdminTemplate> {
  const actor = requireTemplateAdmin(viewer);
  const { expectedUpdatedAt, ...fields } = input;
  try {
    const row = await db.transaction(async (tx) => {
      const current = await lockTemplate(tx, templateId);
      assertEditable(current);
      assertExpectedUpdatedAt(current, expectedUpdatedAt);
      if (fields.slug && fields.slug !== current.slug && current.status !== "draft") {
        throw new TemplateError("INVALID_STATE", "A published address cannot change.");
      }
      const [updated] = await tx
        .update(templates)
        .set({ ...fields, updatedBy: actor.userId, updatedAt: new Date() })
        .where(eq(templates.id, templateId))
        .returning();
      return updated;
    });
    const [template] = await withArtifacts(db, row ? [row] : []);
    if (!template) throw new TemplateError("STORAGE_FAILED", "The template could not be saved.");
    return template;
  } catch (error) {
    if (isSlugConflict(error)) throw slugTaken();
    throw error;
  }
}

export async function listTemplatesForAdmin(
  db: Database,
  viewer: TemplateViewer,
  query: TemplateAdminListQuery,
): Promise<AdminTemplatePage> {
  requireTemplateAdmin(viewer);
  const cleanSearch = query.search?.trim() ?? "";
  const where = and(
    isNull(templates.deletedAt),
    query.type ? eq(templates.type, query.type) : undefined,
    query.status ? eq(templates.status, query.status) : undefined,
    query.category ? eq(templates.category, query.category) : undefined,
    cleanSearch ? matchesSearch(cleanSearch) : undefined,
  );
  const [anyRow] = await db
    .select({ id: templates.id })
    .from(templates)
    .where(isNull(templates.deletedAt))
    .limit(1);
  const [totals] = await db.select({ total: count() }).from(templates).where(where);
  const rows = await db
    .select()
    .from(templates)
    .where(where)
    .orderBy(desc(templates.updatedAt), desc(templates.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  const total = totals?.total ?? 0;
  return {
    items: await withArtifacts(db, rows),
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
    hasAny: Boolean(anyRow),
  };
}
