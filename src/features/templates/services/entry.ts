import { eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { templates } from "~/db/schema";
import { assertTemplateAccess, type TemplateViewer } from "~/features/templates/services/access";
import { templateNotFound } from "~/features/templates/services/errors";
import type { TemplateCategory, TemplateType } from "~/features/templates/types/template";

/**
 * The identity a protected detail page may render before TPL-04/TPL-05 own the
 * full contract. It deliberately excludes source bytes and structured design
 * data: an entry screen must never ship a template's content in its payload.
 */
export interface TemplateEntry {
  slug: string;
  type: TemplateType;
  name: string;
  category: TemplateCategory | null;
  shortDescription: string | null;
}

export async function getTemplateEntry(
  db: Database,
  viewer: TemplateViewer,
  slug: string,
): Promise<TemplateEntry> {
  const [row] = await db
    .select({
      slug: templates.slug,
      type: templates.type,
      name: templates.name,
      category: templates.category,
      shortDescription: templates.shortDescription,
      status: templates.status,
      deletedAt: templates.deletedAt,
    })
    .from(templates)
    .where(eq(templates.slug, slug))
    .limit(1);
  assertTemplateAccess(viewer, "open", row ?? null);
  if (!row) throw templateNotFound();

  const { type, name, category, shortDescription } = row;
  return { slug: row.slug, type, name, category, shortDescription };
}
