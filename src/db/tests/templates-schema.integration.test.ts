import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq, inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import {
  type InsertTemplateArtifactRow,
  type InsertTemplateRow,
  templateArtifacts,
  templates,
  users,
} from "~/db/schema";

const connection = createDatabase(getTestDatabaseUrl());
const migrationsFolder = fileURLToPath(new URL("../../../migrations", import.meta.url));
const templateIds: string[] = [];
const userIds: string[] = [];

beforeAll(async () => {
  await migrate(connection.db, { migrationsFolder });
});

afterEach(async () => {
  if (templateIds.length > 0) {
    await connection.db
      .delete(templateArtifacts)
      .where(inArray(templateArtifacts.templateId, templateIds));
    await connection.db.delete(templates).where(inArray(templates.id, templateIds));
    templateIds.length = 0;
  }
  while (userIds.length > 0) {
    const id = userIds.pop();
    if (id) await connection.db.delete(users).where(eq(users.id, id));
  }
});

afterAll(async () => {
  await connection.pool.end();
});

function draft(overrides: Partial<InsertTemplateRow> = {}): InsertTemplateRow {
  const id = randomUUID();
  templateIds.push(id);
  return {
    id,
    slug: `schema-${id}`,
    type: "design_md",
    name: "Schema fixture",
    ...overrides,
  };
}

/** Every column the database demands before a row may be published. */
const publishable = {
  status: "published",
  publishedAt: new Date("2027-01-01T00:00:00Z"),
  shortDescription: "Development fixture.",
  category: "saas",
  licenseId: "LicenseRef-Test-Fixture",
  redistribution: "permitted",
  redistributionNote: "Original test fixture.",
} satisfies Partial<InsertTemplateRow>;

function artifact(
  templateId: string,
  overrides: Partial<InsertTemplateArtifactRow> = {},
): InsertTemplateArtifactRow {
  const id = randomUUID();
  return {
    id,
    templateId,
    kind: "design_md",
    storageKey: `templates/${templateId}/design_md/${id}.md`,
    contentType: "text/markdown",
    byteLength: 3,
    sha256: "a".repeat(64),
    version: 1,
    status: "active",
    ...overrides,
  };
}

async function violates(promise: Promise<unknown>, constraint: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({
    cause: expect.objectContaining({ constraint }),
  });
}

describe("template schema integrity", () => {
  it("defaults a new row to an unpublished draft with unverified redistribution", async () => {
    const [row] = await connection.db.insert(templates).values(draft()).returning();

    expect(row).toMatchObject({
      status: "draft",
      redistribution: "unverified",
      tags: [],
      publishedAt: null,
      deletedAt: null,
    });
  });

  it("rejects duplicate and unsafe slugs", async () => {
    const first = draft();
    await connection.db.insert(templates).values(first);

    await violates(
      connection.db.insert(templates).values(draft({ slug: first.slug })),
      "templates_slug_unique",
    );
    for (const slug of ["Upper-Case", "trailing-", "../etc", "a b", "x".repeat(81)]) {
      await violates(
        connection.db.insert(templates).values(draft({ slug })),
        "templates_slug_check",
      );
    }
  });

  it("cannot store a published row that is missing publication requirements", async () => {
    for (const missing of [
      { publishedAt: null },
      { shortDescription: null },
      { category: null },
      { licenseId: null },
      { redistribution: "unverified" as const },
      { deletedAt: new Date() },
    ]) {
      await violates(
        connection.db.insert(templates).values(draft({ ...publishable, ...missing })),
        "templates_publication_check",
      );
    }
    await expect(connection.db.insert(templates).values(draft(publishable))).resolves.toBeDefined();
  });

  it("allows one active artifact per slot and keeps superseded versions", async () => {
    const template = draft();
    await connection.db.insert(templates).values(template);
    const templateId = template.id as string;
    await connection.db.insert(templateArtifacts).values(artifact(templateId));

    await violates(
      connection.db.insert(templateArtifacts).values(artifact(templateId, { version: 2 })),
      "template_artifacts_active_slot_unique",
    );
    await violates(
      connection.db
        .insert(templateArtifacts)
        .values(artifact(templateId, { status: "superseded" })),
      "template_artifacts_slot_version_unique",
    );
    await expect(
      connection.db
        .insert(templateArtifacts)
        .values(artifact(templateId, { version: 2, status: "superseded" })),
    ).resolves.toBeDefined();
  });

  it("requires a path for supporting assets only", async () => {
    const template = draft({ type: "html" });
    await connection.db.insert(templates).values(template);
    const templateId = template.id as string;

    await violates(
      connection.db.insert(templateArtifacts).values(artifact(templateId, { kind: "asset" })),
      "template_artifacts_path_check",
    );
    await violates(
      connection.db.insert(templateArtifacts).values(artifact(templateId, { path: "x.css" })),
      "template_artifacts_path_check",
    );
  });

  it("refuses to hard delete a template that still has artifacts", async () => {
    const template = draft();
    await connection.db.insert(templates).values(template);
    const templateId = template.id as string;
    await connection.db.insert(templateArtifacts).values(artifact(templateId));

    await violates(
      connection.db.delete(templates).where(eq(templates.id, templateId)),
      "template_artifacts_template_id_templates_id_fk",
    );
  });

  it("keeps templates when the administrator account is removed", async () => {
    const adminId = randomUUID();
    userIds.push(adminId);
    await connection.db
      .insert(users)
      .values({ id: adminId, name: "Template Admin", email: `${adminId}@example.test` });
    const template = draft({ createdBy: adminId, updatedBy: adminId });
    await connection.db.insert(templates).values(template);

    await connection.db.delete(users).where(eq(users.id, adminId));

    const [row] = await connection.db
      .select()
      .from(templates)
      .where(eq(templates.id, template.id as string));
    expect(row).toMatchObject({ createdBy: null, updatedBy: null });
  });
});
