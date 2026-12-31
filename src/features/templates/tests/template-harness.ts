import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { adminAuditLogs, templateArtifacts, templates } from "~/db/schema";
import { removeSeededUsers, seedUser } from "~/features/admin/test-fixtures";
import type { TemplateViewer } from "~/features/templates/services/access";
import { createTemplateDraft } from "~/features/templates/services/admin";
import { storeTemplateArtifact } from "~/features/templates/services/artifacts";
import { changeTemplateStatus } from "~/features/templates/services/lifecycle";
import type { PublicationValidators } from "~/features/templates/services/publication";
import type { TemplateDraftInput } from "~/features/templates/types/admin";
import type { TemplateType } from "~/features/templates/types/template";
import { FileSystemArtifactStore } from "~/lib/storage/fs-store";
import {
  DEV_DESIGN_DATA,
  DEV_DESIGN_MD,
  DEV_HTML_SOURCE,
  DEV_THUMBNAIL_PNG,
} from "./template-fixtures";

/** Stands in for the TPL-03 and TPL-05 validators, which do not exist yet. */
const APPROVING_VALIDATORS: PublicationValidators = {
  design_md: async () => [],
  html: async () => [],
};

const bytes = (value: string) => new TextEncoder().encode(value);

export const getRequest = (path: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${path}`, { headers });

/** The test database, a temporary filesystem store and seeded identities. */
export async function createTemplateHarness() {
  const connection = createDatabase(getTestDatabaseUrl());
  const migrationsFolder = fileURLToPath(new URL("../../../../migrations", import.meta.url));
  await migrate(connection.db, { migrationsFolder });
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-templates-"));
  const store = new FileSystemArtifactStore(directory);
  const adminUser = await seedUser({ emailPrefix: "template-admin" });
  const memberUser = await seedUser({ emailPrefix: "template-member" });
  const admin: TemplateViewer = { kind: "admin", userId: adminUser.id, email: adminUser.email };
  const member: TemplateViewer = { kind: "member", userId: memberUser.id };
  const guest: TemplateViewer = { kind: "guest" };
  const deps = { db: connection.db, store, validators: APPROVING_VALIDATORS };
  const createdIds: string[] = [];

  async function draft(type: TemplateType, overrides: Partial<TemplateDraftInput> = {}) {
    const created = await createTemplateDraft(connection.db, admin, {
      type,
      slug: `dev-${randomUUID()}`,
      name: "Development fixture",
      shortDescription: "Development fixture for automated tests.",
      category: "saas",
      licenseId: "LicenseRef-Test-Fixture",
      redistribution: "permitted",
      redistributionNote: "Original test fixture written for this repository.",
      ...overrides,
    });
    createdIds.push(created.id);
    return created;
  }

  function upload(
    templateId: string,
    kind: Parameters<typeof storeTemplateArtifact>[3]["kind"],
    contentType: string,
    body: Uint8Array,
    assetPath?: string,
  ) {
    return storeTemplateArtifact(deps, admin, templateId, {
      kind,
      contentType,
      body,
      ...(assetPath === undefined ? {} : { path: assetPath }),
    });
  }

  /** A draft that satisfies every publication requirement. */
  async function complete(type: TemplateType, overrides: Partial<TemplateDraftInput> = {}) {
    const created = await draft(type, overrides);
    await upload(created.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    if (type === "design_md") {
      await upload(created.id, "design_md", "text/markdown", bytes(DEV_DESIGN_MD));
      await upload(
        created.id,
        "design_data",
        "application/json",
        bytes(JSON.stringify(DEV_DESIGN_DATA)),
      );
    } else {
      await upload(created.id, "html_source", "text/html", bytes(DEV_HTML_SOURCE));
      await upload(created.id, "html_preview", "text/html", bytes(DEV_HTML_SOURCE));
    }
    return created;
  }

  async function published(type: TemplateType, overrides: Partial<TemplateDraftInput> = {}) {
    const created = await complete(type, overrides);
    return changeTemplateStatus(deps, admin, created.id, { action: "publish" });
  }

  /** Endpoint dependencies as seen by one caller. */
  const viewAs = (viewer: TemplateViewer) => ({ ...deps, resolveViewer: async () => viewer });

  const unpublish = (templateId: string) =>
    changeTemplateStatus(deps, admin, templateId, { action: "unpublish" });

  async function dispose(): Promise<void> {
    if (createdIds.length > 0) {
      await connection.db
        .delete(templateArtifacts)
        .where(inArray(templateArtifacts.templateId, createdIds));
      await connection.db.delete(templates).where(inArray(templates.id, createdIds));
    }
    await connection.db
      .delete(adminAuditLogs)
      .where(inArray(adminAuditLogs.actorEmail, [adminUser.email]));
    await removeSeededUsers();
    await connection.pool.end();
    await rm(directory, { recursive: true, force: true });
  }

  return {
    db: connection.db,
    store,
    deps,
    admin,
    member,
    guest,
    adminUser,
    memberUser,
    draft,
    upload,
    complete,
    published,
    unpublish,
    viewAs,
    /** Registers a template created outside `draft` so `dispose` removes it. */
    track: (templateId: string) => createdIds.push(templateId),
    dispose,
  };
}

export type TemplateHarness = Awaited<ReturnType<typeof createTemplateHarness>>;
