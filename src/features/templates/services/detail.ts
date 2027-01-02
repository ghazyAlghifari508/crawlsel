import { and, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type TemplateArtifactRow,
  type TemplateRow,
  templateArtifacts,
  templates,
} from "~/db/schema";
import { assertTemplateAccess, type TemplateViewer } from "~/features/templates/services/access";
import {
  readTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import { listRelatedTemplates, templateMedia } from "~/features/templates/services/catalog";
import {
  projectTemplateDesignPresentation,
  toPublicDesignData,
} from "~/features/templates/services/design-projection";
import { templateNotFound } from "~/features/templates/services/errors";
import { listActiveArtifacts } from "~/features/templates/services/records";
import { templateDesignDataSchema } from "~/features/templates/types/design-data";
import type { TemplateDetail, TemplateFileLink } from "~/features/templates/types/detail";
import { TEMPLATE_LIMITS, type TemplateArtifactKind } from "~/features/templates/types/template";

/** The preview document and structured data are never handed out as files. */
const DOWNLOADABLE: readonly TemplateArtifactKind[] = [
  "design_md",
  "html_source",
  "html_package",
  "asset",
];

export async function findBySlug(db: Database, slug: string): Promise<TemplateRow | null> {
  const [row] = await db.select().from(templates).where(eq(templates.slug, slug)).limit(1);
  return row ?? null;
}

function fileName(slug: string, artifact: TemplateArtifactRow): string {
  if (artifact.kind === "design_md") return `${slug}-DESIGN.md`;
  if (artifact.kind === "html_source") return `${slug}.html`;
  if (artifact.kind === "html_package") return `${slug}.zip`;
  return artifact.path.slice(artifact.path.lastIndexOf("/") + 1);
}

function fileLink(slug: string, artifact: TemplateArtifactRow): TemplateFileLink {
  return {
    artifactId: artifact.id,
    fileName: fileName(slug, artifact),
    contentType: artifact.contentType,
    byteLength: artifact.byteLength,
    sha256: artifact.sha256,
    downloadUrl: `/api/templates/${slug}/artifacts/${artifact.id}`,
  };
}

const decode = (body: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);

export async function getTemplateDetail(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  slug: string,
  signal?: AbortSignal,
): Promise<TemplateDetail> {
  const template = await findBySlug(deps.db, slug);
  assertTemplateAccess(viewer, "open", template);
  const artifacts = await listActiveArtifacts(deps.db, [template.id]);
  const find = (kind: TemplateArtifactKind) => artifacts.find((item) => item.kind === kind);
  const read = (artifact: TemplateArtifactRow) =>
    readTemplateArtifact(deps.store, artifact, signal);

  const source = find(template.type === "design_md" ? "design_md" : "html_source");
  const inline = source && source.byteLength <= TEMPLATE_LIMITS.inlineSourceBytes;
  const sourceContent = inline
    ? await read(source)
        .then(decode)
        .catch((error: unknown) => {
          if (template.type === "design_md" || signal?.aborted) throw error;
          return null;
        })
    : null;
  const base = {
    id: template.id,
    slug: template.slug,
    status: template.status,
    name: template.name,
    shortDescription: template.shortDescription,
    description: template.description,
    category: template.category,
    tags: template.tags,
    originalUrl: template.originalUrl,
    author: template.authorName ? { name: template.authorName, url: template.authorUrl } : null,
    license: {
      id: template.licenseId,
      notes: template.licenseNotes,
      redistribution: template.redistribution,
    },
    publishedAt: template.publishedAt?.toISOString() ?? null,
    updatedAt: template.updatedAt.toISOString(),
    ...templateMedia(template, artifacts),
    source: source
      ? {
          ...fileLink(template.slug, source),
          content: sourceContent,
        }
      : null,
    assets: artifacts
      .filter((item) => item.kind === "asset")
      .map((item) => ({ ...fileLink(template.slug, item), path: item.path })),
    related: await listRelatedTemplates(deps.db, template),
  };

  if (template.type === "html") {
    const archive = find("html_package");
    return {
      ...base,
      type: "html",
      package: archive ? fileLink(template.slug, archive) : null,
      previewAvailable: Boolean(find("html_preview")),
    };
  }

  const data = find("design_data");
  let validData: ReturnType<typeof templateDesignDataSchema.safeParse> | null = null;
  if (data) {
    try {
      validData = templateDesignDataSchema.safeParse(JSON.parse(decode(await read(data))));
    } catch {
      validData = null;
    }
  }
  const freshData =
    validData?.success &&
    !(
      validData.data.schemaVersion === 2 &&
      source &&
      validData.data.source.sha256 !== source.sha256
    )
      ? validData.data
      : null;
  return {
    ...base,
    type: "design_md",
    designData: freshData ? toPublicDesignData(freshData) : null,
    presentation: freshData
      ? projectTemplateDesignPresentation(freshData, {
          name: template.name,
          shortDescription: template.shortDescription,
          description: template.description,
        })
      : null,
  };
}

export interface TemplateDownload {
  body: Uint8Array;
  contentType: string;
  fileName: string;
}

export async function getTemplateDownload(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  slug: string,
  artifactId: string,
  signal?: AbortSignal,
): Promise<TemplateDownload> {
  const template = await findBySlug(deps.db, slug);
  assertTemplateAccess(viewer, "open", template);
  // Scoped by template id, so another template's artifact id resolves to nothing.
  const [artifact] = await deps.db
    .select()
    .from(templateArtifacts)
    .where(
      and(
        eq(templateArtifacts.id, artifactId),
        eq(templateArtifacts.templateId, template.id),
        eq(templateArtifacts.status, "active"),
      ),
    )
    .limit(1);
  if (!artifact || !DOWNLOADABLE.includes(artifact.kind)) throw templateNotFound();
  return {
    body: await readTemplateArtifact(deps.store, artifact, signal),
    contentType: artifact.contentType,
    fileName: fileName(template.slug, artifact),
  };
}

/** Thumbnail or favicon; `isPublic` tells the caller whether it may be cached. */
export async function getTemplateMedia(
  db: Database,
  viewer: TemplateViewer,
  slug: string,
  kind: "thumbnail" | "favicon",
): Promise<{ artifact: TemplateArtifactRow; isPublic: boolean }> {
  const template = await findBySlug(db, slug);
  assertTemplateAccess(viewer, "media", template);
  const artifacts = await listActiveArtifacts(db, [template.id]);
  const artifact = artifacts.find((item) => item.kind === kind);
  if (!artifact) throw templateNotFound();
  return { artifact, isPublic: template.status === "published" };
}
