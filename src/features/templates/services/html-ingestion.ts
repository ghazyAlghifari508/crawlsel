import { and, eq } from "drizzle-orm";
import { templateArtifacts, templates } from "~/db/schema";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import { validateTemplateArtifact } from "~/features/templates/services/artifact-rules";
import {
  readTemplateArtifact,
  storeTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import { TemplateError, templateNotFound } from "~/features/templates/services/errors";
import { inspectHtmlArchive } from "~/features/templates/services/html-archive";
import {
  type PreviewResource,
  prepareTemplatePreview,
} from "~/features/templates/services/html-preview";
import {
  assertEditable,
  assertExpectedUpdatedAt,
  listActiveArtifacts,
  lockTemplate,
} from "~/features/templates/services/records";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import { TEMPLATE_LIMITS } from "~/features/templates/types/template";

const utf8Fatal = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export interface IngestHtmlSourceResult {
  sourceArtifact: AdminTemplateArtifact;
  previewArtifact: AdminTemplateArtifact;
  reusedExisting: boolean;
}

export interface IngestHtmlArchiveResult {
  packageArtifact: AdminTemplateArtifact;
  sourceArtifact: AdminTemplateArtifact;
  previewArtifact: AdminTemplateArtifact;
  entryPath: string;
  entryCandidates: string[];
  assetCount: number;
}

async function loadEditableHtmlTemplate(deps: TemplateStorageDeps, templateId: string) {
  const [template] = await deps.db
    .select()
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();
  assertEditable(template);
  if (template.type !== "html") {
    throw new TemplateError(
      "ARTIFACT_INVALID",
      "This artifact does not belong to this template type.",
    );
  }
  return template;
}

/** Restores a previously active artifact slot if a paired write fails mid-flight. */
async function restoreArtifactRow(
  deps: TemplateStorageDeps,
  templateId: string,
  newArtifactId: string,
  previousArtifactId: string | null,
): Promise<void> {
  await deps.db
    .transaction(async (tx) => {
      await lockTemplate(tx, templateId);
      await tx
        .update(templateArtifacts)
        .set({ status: "failed" })
        .where(
          and(eq(templateArtifacts.id, newArtifactId), eq(templateArtifacts.status, "active")),
        );
      if (previousArtifactId) {
        await tx
          .update(templateArtifacts)
          .set({ status: "active" })
          .where(
            and(
              eq(templateArtifacts.id, previousArtifactId),
              eq(templateArtifacts.status, "superseded"),
            ),
          );
      }
    })
    .catch(() => undefined);
}

/**
 * Retires an archive whose entry document is no longer the active source, so
 * the detail never offers a ZIP that does not contain the served document.
 */
async function retireStalePackage(deps: TemplateStorageDeps, templateId: string): Promise<void> {
  await deps.db.transaction(async (tx) => {
    await lockTemplate(tx, templateId);
    await tx
      .update(templateArtifacts)
      .set({ status: "superseded" })
      .where(
        and(
          eq(templateArtifacts.templateId, templateId),
          eq(templateArtifacts.kind, "html_package"),
          eq(templateArtifacts.status, "active"),
        ),
      );
  });
}

/**
 * Validates and ingests a self-contained HTML document without mutating the
 * original bytes. Stores `html_source` and `html_preview` together with
 * compensating rollback on mid-write failure.
 */
export async function ingestHtmlSource(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  input: {
    body: Uint8Array;
    contentType: string;
    /** Optional pre-built self-contained preview bytes from an authorized extraction. */
    previewBody?: Uint8Array;
    expectedUpdatedAt?: string;
  },
): Promise<IngestHtmlSourceResult> {
  requireTemplateAdmin(viewer);
  const template = await loadEditableHtmlTemplate(deps, templateId);
  assertExpectedUpdatedAt(template, input.expectedUpdatedAt);

  validateTemplateArtifact("html", {
    kind: "html_source",
    contentType: input.contentType,
    body: input.body,
  });
  let html: string;
  try {
    html = utf8Fatal.decode(input.body);
  } catch {
    throw new TemplateError("ARTIFACT_INVALID", "The HTML file must be valid UTF-8 text.");
  }
  if (!/<(?:!doctype\s+html|html\b|body\b)/i.test(html)) {
    throw new TemplateError("ARTIFACT_INVALID", "Upload a complete HTML document.");
  }

  let previewBytes = input.body;
  if (input.previewBody) {
    validateTemplateArtifact("html", {
      kind: "html_preview",
      contentType: "text/html",
      body: input.previewBody,
    });
    let previewText: string;
    try {
      previewText = utf8Fatal.decode(input.previewBody);
    } catch {
      throw new TemplateError("ARTIFACT_INVALID", "The HTML preview must be valid UTF-8 text.");
    }
    if (!/<(?:!doctype\s+html|html\b|body\b)/i.test(previewText)) {
      throw new TemplateError("ARTIFACT_INVALID", "The HTML preview is not a complete document.");
    }
    prepareTemplatePreview(input.previewBody);
    previewBytes = input.previewBody;
  } else {
    prepareTemplatePreview(input.body);
  }

  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const prevSource = artifacts.find((a) => a.kind === "html_source") ?? null;
  const prevPreview = artifacts.find((a) => a.kind === "html_preview") ?? null;

  const sourceArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
    kind: "html_source",
    contentType: "text/html",
    body: input.body,
  });

  let previewArtifact: AdminTemplateArtifact;
  try {
    previewArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
      kind: "html_preview",
      contentType: "text/html",
      body: previewBytes,
    });
  } catch (error) {
    await restoreArtifactRow(deps, templateId, sourceArtifact.id, prevSource?.id ?? null);
    throw error;
  }

  const previousPackage = artifacts.find((a) => a.kind === "html_package") ?? null;
  if (previousPackage && prevSource?.sha256 !== sourceArtifact.sha256) {
    // The archive entry and the served source must stay the same document.
    await retireStalePackage(deps, templateId);
  }

  return {
    sourceArtifact,
    previewArtifact,
    reusedExisting: prevSource?.sha256 === sourceArtifact.sha256 && Boolean(prevPreview),
  };
}

/**
 * Validates and ingests a multi-file HTML ZIP archive purely in memory.
 * Preserves the original archive as `html_package`, extracts the selected entry
 * HTML as `html_source`/`html_preview`, and stores validated supporting assets
 * as `asset` rows so TPL-05 preview resolution works unchanged.
 */
export async function ingestHtmlArchive(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  input: {
    body: Uint8Array;
    contentType: string;
    entryPath?: string;
    expectedUpdatedAt?: string;
  },
): Promise<IngestHtmlArchiveResult> {
  requireTemplateAdmin(viewer);
  const template = await loadEditableHtmlTemplate(deps, templateId);
  assertExpectedUpdatedAt(template, input.expectedUpdatedAt);

  validateTemplateArtifact("html", {
    kind: "html_package",
    contentType: input.contentType,
    body: input.body,
  });
  const inspected = inspectHtmlArchive(input.body);
  const chosenPath = input.entryPath ?? inspected.entryCandidates[0];
  const entry = inspected.entries.find((item) => item.kind === "html" && item.path === chosenPath);
  if (!entry) {
    throw new TemplateError(
      "ARTIFACT_INVALID",
      "The selected entry HTML document does not exist in this archive.",
    );
  }
  const assets = inspected.entries.filter((item) => item.kind === "asset");
  const resources: PreviewResource[] = assets.map((asset) => ({
    path: asset.path,
    contentType: asset.contentType,
    body: asset.body,
  }));
  prepareTemplatePreview(entry.body, resources);

  const existing = await listActiveArtifacts(deps.db, [templateId]);
  const keptNonArchiveBytes = existing
    .filter(
      (a) =>
        a.kind !== "html_package" &&
        a.kind !== "html_source" &&
        a.kind !== "html_preview" &&
        a.kind !== "asset",
    )
    .reduce((sum, a) => sum + a.byteLength, 0);
  const incomingBytes =
    input.body.byteLength +
    entry.body.byteLength * 2 +
    assets.reduce((sum, a) => sum + a.byteLength, 0);
  if (keptNonArchiveBytes + incomingBytes > TEMPLATE_LIMITS.activeBytesPerTemplate) {
    throw new TemplateError("ARTIFACT_TOO_LARGE", "This template has no storage left.");
  }

  const prevPackage = existing.find((a) => a.kind === "html_package") ?? null;
  const prevSource = existing.find((a) => a.kind === "html_source") ?? null;
  const prevPreview = existing.find((a) => a.kind === "html_preview") ?? null;
  const prevAssets = existing.filter((a) => a.kind === "asset");
  const incomingPaths = new Set(assets.map((a) => a.path));

  const activatedRollbacks: Array<{ newId: string; prevId: string | null }> = [];
  try {
    const packageArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
      kind: "html_package",
      contentType: "application/zip",
      body: input.body,
    });
    activatedRollbacks.push({ newId: packageArtifact.id, prevId: prevPackage?.id ?? null });

    const sourceArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
      kind: "html_source",
      contentType: "text/html",
      body: entry.body,
    });
    activatedRollbacks.push({ newId: sourceArtifact.id, prevId: prevSource?.id ?? null });

    const previewArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
      kind: "html_preview",
      contentType: "text/html",
      body: entry.body,
    });
    activatedRollbacks.push({ newId: previewArtifact.id, prevId: prevPreview?.id ?? null });

    for (const asset of assets) {
      const prev = prevAssets.find((a) => a.path === asset.path) ?? null;
      const stored = await storeTemplateArtifact(deps, viewer, templateId, {
        kind: "asset",
        contentType: asset.contentType,
        body: asset.body,
        path: asset.path,
      });
      activatedRollbacks.push({ newId: stored.id, prevId: prev?.id ?? null });
    }

    const staleAssetIds = prevAssets
      .filter((prev) => !incomingPaths.has(prev.path))
      .map((prev) => prev.id);
    if (staleAssetIds.length > 0) {
      await deps.db.transaction(async (tx) => {
        await lockTemplate(tx, templateId);
        for (const staleId of staleAssetIds) {
          await tx
            .update(templateArtifacts)
            .set({ status: "superseded" })
            .where(and(eq(templateArtifacts.id, staleId), eq(templateArtifacts.status, "active")));
        }
      });
    }

    return {
      packageArtifact,
      sourceArtifact,
      previewArtifact,
      entryPath: entry.path,
      entryCandidates: inspected.entryCandidates,
      assetCount: assets.length,
    };
  } catch (error) {
    for (const item of [...activatedRollbacks].reverse()) {
      await restoreArtifactRow(deps, templateId, item.newId, item.prevId);
    }
    throw error;
  }
}

/** Switches the active entry HTML document derived from the stored `html_package`. */
export async function selectHtmlArchiveEntry(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  entryPath: string,
  expectedUpdatedAt?: string,
): Promise<{
  entryPath: string;
  sourceArtifact: AdminTemplateArtifact;
  previewArtifact: AdminTemplateArtifact;
}> {
  requireTemplateAdmin(viewer);
  const template = await loadEditableHtmlTemplate(deps, templateId);
  assertExpectedUpdatedAt(template, expectedUpdatedAt);

  const existing = await listActiveArtifacts(deps.db, [templateId]);
  const pkg = existing.find((a) => a.kind === "html_package");
  if (!pkg) {
    throw new TemplateError("INVALID_STATE", "Upload a ZIP archive before selecting an entry.");
  }
  const zipBytes = await readTemplateArtifact(deps.store, pkg);
  const inspected = inspectHtmlArchive(zipBytes);
  const entry = inspected.entries.find((item) => item.kind === "html" && item.path === entryPath);
  if (!entry) {
    throw new TemplateError("INVALID_REQUEST", "That entry document is not in this archive.");
  }
  const resources: PreviewResource[] = inspected.entries
    .filter((item) => item.kind === "asset")
    .map((asset) => ({ path: asset.path, contentType: asset.contentType, body: asset.body }));
  prepareTemplatePreview(entry.body, resources);

  const prevSource = existing.find((a) => a.kind === "html_source") ?? null;
  const sourceArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
    kind: "html_source",
    contentType: "text/html",
    body: entry.body,
  });
  let previewArtifact: AdminTemplateArtifact;
  try {
    previewArtifact = await storeTemplateArtifact(deps, viewer, templateId, {
      kind: "html_preview",
      contentType: "text/html",
      body: entry.body,
    });
  } catch (error) {
    await restoreArtifactRow(deps, templateId, sourceArtifact.id, prevSource?.id ?? null);
    throw error;
  }

  return {
    entryPath: entry.path,
    sourceArtifact,
    previewArtifact,
  };
}
