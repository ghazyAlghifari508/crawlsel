import {
  and,
  arrayOverlaps,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { templateArtifacts, templates } from "~/db/schema";
import type {
  CatalogPage,
  CatalogQuery,
  CatalogTemplate,
} from "~/features/templates/types/catalog";
import {
  TEMPLATE_LIMITS,
  type TemplateArtifactKind,
  type TemplateCategory,
  type TemplateType,
} from "~/features/templates/types/template";

/** Explicit projection: a column added to the table stays private by default. */
const summaryColumns = {
  id: templates.id,
  slug: templates.slug,
  type: templates.type,
  name: templates.name,
  shortDescription: templates.shortDescription,
  category: templates.category,
  tags: templates.tags,
  thumbnailAlt: templates.thumbnailAlt,
};

interface MediaArtifact {
  id: string;
  kind: TemplateArtifactKind;
  width: number | null;
  height: number | null;
}

const isPublished = () => and(eq(templates.status, "published"), isNull(templates.deletedAt));

/** Public media addresses name the template only; the version busts caches. */
export function templateMedia(
  template: { slug: string; name: string; thumbnailAlt: string | null },
  artifacts: readonly MediaArtifact[],
): Pick<CatalogTemplate, "thumbnail" | "favicon"> {
  const url = (kind: "thumbnail" | "favicon", version: string) =>
    `/api/templates/${template.slug}/${kind}?v=${version}`;
  const thumbnail = artifacts.find((artifact) => artifact.kind === "thumbnail");
  const favicon = artifacts.find((artifact) => artifact.kind === "favicon");
  return {
    thumbnail: thumbnail
      ? {
          url: url("thumbnail", thumbnail.id),
          width: thumbnail.width,
          height: thumbnail.height,
          alt: template.thumbnailAlt ?? `${template.name} thumbnail`,
        }
      : null,
    favicon: favicon ? { url: url("favicon", favicon.id) } : null,
  };
}

interface SummaryRow {
  id: string;
  slug: string;
  type: TemplateType;
  name: string;
  shortDescription: string | null;
  category: TemplateCategory | null;
  tags: string[];
  thumbnailAlt: string | null;
}

async function toCatalogTemplates(
  db: Database,
  rows: readonly SummaryRow[],
): Promise<CatalogTemplate[]> {
  if (rows.length === 0) return [];
  const media = await db
    .select({
      templateId: templateArtifacts.templateId,
      id: templateArtifacts.id,
      kind: templateArtifacts.kind,
      width: templateArtifacts.width,
      height: templateArtifacts.height,
    })
    .from(templateArtifacts)
    .where(
      and(
        inArray(
          templateArtifacts.templateId,
          rows.map((row) => row.id),
        ),
        inArray(templateArtifacts.kind, ["thumbnail", "favicon"]),
        eq(templateArtifacts.status, "active"),
      ),
    );

  return rows.flatMap((row) => {
    const { id, slug, type, name, shortDescription, category, tags } = row;
    // The database already requires both for published rows.
    if (!shortDescription || !category) return [];
    const artifacts = media.filter((item) => item.templateId === id);
    return [
      { id, slug, type, name, shortDescription, category, tags, ...templateMedia(row, artifacts) },
    ];
  });
}

function matches(search: string) {
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return or(
    ilike(templates.name, pattern),
    ilike(templates.shortDescription, pattern),
    sql`array_to_string(${templates.tags}, ' ') ILIKE ${pattern}`,
  );
}

export async function listCatalog(db: Database, query: CatalogQuery): Promise<CatalogPage> {
  const where = and(
    isPublished(),
    query.type ? eq(templates.type, query.type) : undefined,
    query.category ? eq(templates.category, query.category) : undefined,
    query.q ? matches(query.q) : undefined,
  );
  const [totals] = await db.select({ total: count() }).from(templates).where(where);
  const rows = await db
    .select(summaryColumns)
    .from(templates)
    .where(where)
    .orderBy(desc(templates.publishedAt), desc(templates.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  const total = totals?.total ?? 0;
  return {
    items: await toCatalogTemplates(db, rows),
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
  };
}

/** Published templates of the same type that share a category or a tag. */
export async function listRelatedTemplates(
  db: Database,
  source: { id: string; type: TemplateType; category: TemplateCategory | null; tags: string[] },
): Promise<CatalogTemplate[]> {
  const shared = or(
    source.category ? eq(templates.category, source.category) : undefined,
    source.tags.length > 0 ? arrayOverlaps(templates.tags, source.tags) : undefined,
  );
  if (!shared) return [];
  const rows = await db
    .select(summaryColumns)
    .from(templates)
    .where(and(isPublished(), ne(templates.id, source.id), eq(templates.type, source.type), shared))
    .orderBy(desc(templates.publishedAt), desc(templates.id))
    .limit(TEMPLATE_LIMITS.relatedTemplates);
  return toCatalogTemplates(db, rows);
}
