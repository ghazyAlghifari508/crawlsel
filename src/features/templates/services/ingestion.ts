import { and, eq, inArray } from "drizzle-orm";
import { templateArtifacts, templates } from "~/db/schema";
import type { DesignLanguage } from "~/features/scrape/types/design-language";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import {
  storeTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import {
  type IngestDesignMarkdownResult,
  ingestDesignMarkdown,
} from "~/features/templates/services/design-ingestion";
import { TemplateError } from "~/features/templates/services/errors";
import {
  type IngestHtmlArchiveResult,
  type IngestHtmlSourceResult,
  ingestHtmlArchive,
  ingestHtmlSource,
} from "~/features/templates/services/html-ingestion";
import {
  assertEditable,
  assertExpectedUpdatedAt,
  lockTemplate,
} from "~/features/templates/services/records";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import type { TemplateArtifactKind } from "~/features/templates/types/template";

/**
 * Shared template resource ingestion contract used by manual administrator
 * uploads (TPL-06) and designed to accept authorized extraction artifacts
 * (TPL-07) without depending on browser File/FormData objects, extraction jobs,
 * AI calls, or credits.
 */
export type TemplateResourceInput =
  | {
      kind: "design_md";
      body: Uint8Array;
      contentType: string;
      origin?: "authored" | "parsed" | "extraction";
      canonicalLanguage?: DesignLanguage;
      sourceUrl?: string;
      capturedAt?: string;
      forceReprocess?: boolean;
    }
  | {
      kind: "html_source";
      body: Uint8Array;
      contentType: string;
      previewBody?: Uint8Array;
      expectedUpdatedAt?: string;
    }
  | {
      kind: "html_package";
      body: Uint8Array;
      contentType: string;
      entryPath?: string;
      expectedUpdatedAt?: string;
    }
  | {
      kind: "thumbnail" | "favicon";
      body: Uint8Array;
      contentType: string;
      alt?: string;
    }
  | {
      kind: "asset";
      body: Uint8Array;
      contentType: string;
      path: string;
    }
  | {
      kind: "design_data" | "html_preview";
      body: Uint8Array;
      contentType: string;
    };

export type TemplateResourceIngestionResult =
  | ({ kind: "design_md" } & IngestDesignMarkdownResult)
  | ({ kind: "html_source" } & IngestHtmlSourceResult)
  | ({ kind: "html_package" } & IngestHtmlArchiveResult)
  | {
      kind: "thumbnail" | "favicon" | "asset" | "design_data" | "html_preview";
      artifact: AdminTemplateArtifact;
    };

/**
 * Single authoritative resource ingestion entrypoint. Always enforces
 * administrator authorization, editable template state, format validation,
 * and private template-scoped storage keys.
 */
export async function ingestTemplateResource(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  input: TemplateResourceInput,
): Promise<TemplateResourceIngestionResult> {
  const actor = requireTemplateAdmin(viewer);

  if (input.kind === "design_md") {
    const result = await ingestDesignMarkdown(deps, viewer, templateId, {
      body: input.body,
      contentType: input.contentType,
      origin: input.origin,
      canonicalLanguage: input.canonicalLanguage,
      sourceUrl: input.sourceUrl,
      capturedAt: input.capturedAt,
      forceReprocess: input.forceReprocess,
    });
    return { kind: "design_md", ...result };
  }

  if (input.kind === "html_source") {
    const result = await ingestHtmlSource(deps, viewer, templateId, {
      body: input.body,
      contentType: input.contentType,
      ...(input.previewBody ? { previewBody: input.previewBody } : {}),
      expectedUpdatedAt: input.expectedUpdatedAt,
    });
    return { kind: "html_source", ...result };
  }

  if (input.kind === "html_package") {
    const result = await ingestHtmlArchive(deps, viewer, templateId, {
      body: input.body,
      contentType: input.contentType,
      entryPath: input.entryPath,
      expectedUpdatedAt: input.expectedUpdatedAt,
    });
    return { kind: "html_package", ...result };
  }

  const artifact = await storeTemplateArtifact(deps, viewer, templateId, {
    kind: input.kind,
    contentType: input.contentType,
    body: input.body,
    ...(input.kind === "asset" ? { path: input.path } : {}),
  });

  if (input.kind === "thumbnail" && input.alt !== undefined) {
    await deps.db
      .update(templates)
      .set({ thumbnailAlt: input.alt.trim() || null, updatedBy: actor.userId })
      .where(eq(templates.id, templateId));
  }

  return { kind: input.kind, artifact };
}

/**
 * Retires an active artifact slot from an editable template by marking it
 * `superseded` under row lock. Paired derived artifacts are retired together
 * so stale structured data or extracted archive assets never remain active.
 * Stored objects remain under the TPL-01 retention policy (no unscheduled GC).
 */
export async function removeTemplateArtifact(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  input: { kind: TemplateArtifactKind; path?: string; expectedUpdatedAt?: string },
): Promise<{ removedCount: number; updatedAt: string }> {
  const actor = requireTemplateAdmin(viewer);
  return deps.db.transaction(async (tx) => {
    const current = await lockTemplate(tx, templateId);
    assertEditable(current);
    assertExpectedUpdatedAt(current, input.expectedUpdatedAt);

    let removedCount = 0;
    if (input.kind === "asset") {
      if (!input.path) throw new TemplateError("INVALID_REQUEST", "Asset path is required.");
      const updated = await tx
        .update(templateArtifacts)
        .set({ status: "superseded" })
        .where(
          and(
            eq(templateArtifacts.templateId, templateId),
            eq(templateArtifacts.kind, "asset"),
            eq(templateArtifacts.path, input.path),
            eq(templateArtifacts.status, "active"),
          ),
        )
        .returning({ id: templateArtifacts.id });
      removedCount = updated.length;
    } else {
      const kindsToRetire: TemplateArtifactKind[] =
        input.kind === "design_md"
          ? ["design_md", "design_data"]
          : input.kind === "html_package"
            ? ["html_package", "html_source", "html_preview", "asset"]
            : input.kind === "html_source"
              ? ["html_source", "html_preview"]
              : [input.kind];
      const updated = await tx
        .update(templateArtifacts)
        .set({ status: "superseded" })
        .where(
          and(
            eq(templateArtifacts.templateId, templateId),
            inArray(templateArtifacts.kind, kindsToRetire),
            eq(templateArtifacts.status, "active"),
          ),
        )
        .returning({ id: templateArtifacts.id });
      removedCount = updated.length;
    }

    const [touched] = await tx
      .update(templates)
      .set({ updatedBy: actor.userId, updatedAt: new Date() })
      .where(eq(templates.id, templateId))
      .returning({ updatedAt: templates.updatedAt });
    return {
      removedCount,
      updatedAt: (touched?.updatedAt ?? current.updatedAt).toISOString(),
    };
  });
}
