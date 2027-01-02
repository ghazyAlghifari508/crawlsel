import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, ne } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type TemplateArtifactRow, templateArtifacts, templates } from "~/db/schema";
import { requireTemplateAdmin, type TemplateViewer } from "~/features/templates/services/access";
import {
  type TemplateArtifactUpload,
  type ValidatedTemplateArtifact,
  validateTemplateArtifact,
} from "~/features/templates/services/artifact-rules";
import { TemplateError, templateNotFound } from "~/features/templates/services/errors";
import {
  assertEditable,
  lockTemplate,
  toAdminArtifact,
} from "~/features/templates/services/records";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import { TEMPLATE_LIMITS } from "~/features/templates/types/template";
import { createLogger } from "~/lib/logger";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

const logger = createLogger({ bindings: { area: "templates" } });

export interface TemplateStorageDeps {
  db: Database;
  store: ArtifactStore;
}

const sha256Hex = (body: Uint8Array) => createHash("sha256").update(body).digest("hex");

/** Reads stored bytes and proves they are the ones that were validated. */
export async function readTemplateArtifact(
  store: ArtifactStore,
  row: Pick<TemplateArtifactRow, "storageKey" | "byteLength" | "sha256">,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  let cause: unknown;
  try {
    const stored = await store.get(row.storageKey, signal);
    if (stored?.body.byteLength === row.byteLength && sha256Hex(stored.body) === row.sha256) {
      return stored.body;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    cause = error;
  }
  throw new TemplateError("STORAGE_FAILED", "The template file could not be read.", [], { cause });
}

async function reservePending(
  db: Database,
  actorId: string,
  templateId: string,
  upload: TemplateArtifactUpload,
  validated: ValidatedTemplateArtifact,
): Promise<TemplateArtifactRow> {
  return db.transaction(async (tx) => {
    assertEditable(await lockTemplate(tx, templateId));
    const rows = await tx
      .select()
      .from(templateArtifacts)
      .where(eq(templateArtifacts.templateId, templateId));
    const slot = rows.filter((row) => row.kind === upload.kind && row.path === validated.path);
    const replaced = slot.find((row) => row.status === "active");
    const kept = rows.filter((row) => row.status === "active" && row.id !== replaced?.id);

    const assets = kept.filter((row) => row.kind === "asset").length;
    if (upload.kind === "asset" && assets >= TEMPLATE_LIMITS.assetsPerTemplate) {
      throw new TemplateError("ARTIFACT_INVALID", "This template has its maximum of assets.");
    }
    const keptBytes = kept.reduce((total, row) => total + row.byteLength, 0);
    if (keptBytes + upload.body.byteLength > TEMPLATE_LIMITS.activeBytesPerTemplate) {
      throw new TemplateError("ARTIFACT_TOO_LARGE", "This template has no storage left.");
    }

    const id = randomUUID();
    const version = Math.max(0, ...slot.map((row) => row.version)) + 1;
    const [pending] = await tx
      .insert(templateArtifacts)
      .values({
        id,
        templateId,
        kind: upload.kind,
        path: validated.path,
        // Unique per version: a stored object is never overwritten.
        storageKey: `templates/${templateId}/${upload.kind}/v${version}-${id}.${validated.extension}`,
        contentType: validated.contentType,
        byteLength: upload.body.byteLength,
        sha256: sha256Hex(upload.body),
        version,
        width: validated.width,
        height: validated.height,
        createdBy: actorId,
      })
      .returning();
    if (!pending) throw new TemplateError("STORAGE_FAILED", "The file could not be recorded.");
    return pending;
  });
}

async function activate(
  db: Database,
  actorId: string,
  pending: TemplateArtifactRow,
): Promise<TemplateArtifactRow> {
  return db.transaction(async (tx) => {
    assertEditable(await lockTemplate(tx, pending.templateId));
    await tx
      .update(templateArtifacts)
      .set({ status: "superseded" })
      .where(
        and(
          eq(templateArtifacts.templateId, pending.templateId),
          eq(templateArtifacts.kind, pending.kind),
          eq(templateArtifacts.path, pending.path),
          eq(templateArtifacts.status, "active"),
        ),
      );
    const [active] = await tx
      .update(templateArtifacts)
      .set({ status: "active" })
      .where(and(eq(templateArtifacts.id, pending.id), eq(templateArtifacts.status, "pending")))
      .returning();
    if (!active) throw new TemplateError("STORAGE_FAILED", "The file could not be activated.");
    await tx
      .update(templates)
      .set({ updatedBy: actorId })
      .where(eq(templates.id, pending.templateId));
    return active;
  });
}

/** Confirms an object key strictly belongs to this template's storage prefix. */
export function isTemplateOwnedStorageKey(templateId: string, storageKey: string): boolean {
  return storageKey.startsWith(`templates/${templateId}/`);
}

/** Bytes are removed only once proven uncommitted, template-owned, and unreferenced elsewhere. */
async function discardPending(deps: TemplateStorageDeps, pending: TemplateArtifactRow) {
  try {
    const [failed] = await deps.db
      .update(templateArtifacts)
      .set({ status: "failed" })
      .where(and(eq(templateArtifacts.id, pending.id), eq(templateArtifacts.status, "pending")))
      .returning({ id: templateArtifacts.id, storageKey: templateArtifacts.storageKey });
    if (!failed || !isTemplateOwnedStorageKey(pending.templateId, failed.storageKey)) return;
    const [refs] = await deps.db
      .select({ total: count() })
      .from(templateArtifacts)
      .where(
        and(
          eq(templateArtifacts.storageKey, failed.storageKey),
          ne(templateArtifacts.id, failed.id),
        ),
      );
    if ((refs?.total ?? 0) === 0) await deps.store.delete(failed.storageKey);
  } catch {
    logger.warn("templates.artifact_cleanup_failed", {
      templateId: pending.templateId,
      artifactId: pending.id,
    });
  }
}

/** Validates, stores and activates one file of an unpublished template. */
export async function storeTemplateArtifact(
  deps: TemplateStorageDeps,
  viewer: TemplateViewer,
  templateId: string,
  upload: TemplateArtifactUpload,
): Promise<AdminTemplateArtifact> {
  const actor = requireTemplateAdmin(viewer);
  const [template] = await deps.db
    .select({ type: templates.type, deletedAt: templates.deletedAt })
    .from(templates)
    .where(eq(templates.id, templateId))
    .limit(1);
  if (!template || template.deletedAt) throw templateNotFound();

  const validated = validateTemplateArtifact(template.type, upload);
  const pending = await reservePending(deps.db, actor.userId, templateId, upload, validated);
  try {
    await deps.store.put({
      key: pending.storageKey,
      body: upload.body,
      contentType: validated.contentType,
    });
    return toAdminArtifact(await activate(deps.db, actor.userId, pending));
  } catch (error) {
    await discardPending(deps, pending);
    if (error instanceof TemplateError) throw error;
    throw new TemplateError("STORAGE_FAILED", "The file could not be stored.", [], {
      cause: error,
    });
  }
}
