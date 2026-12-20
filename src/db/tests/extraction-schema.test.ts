import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import {
  rateLimits,
  scrapeArtifactDeletions,
  scrapeArtifacts,
  scrapeDocuments,
  scrapeImages,
  scrapePages,
  scrapes,
  users,
} from "~/db/schema";

const connection = createDatabase(getTestDatabaseUrl());
const migrationsFolder = fileURLToPath(new URL("../../../migrations", import.meta.url));
const createdUserIds: string[] = [];

beforeAll(async () => {
  await migrate(connection.db, { migrationsFolder });
});

afterEach(async () => {
  while (createdUserIds.length > 0) {
    const userId = createdUserIds.pop();
    if (userId) {
      await connection.db
        .delete(scrapeArtifactDeletions)
        .where(eq(scrapeArtifactDeletions.userId, userId));
      await connection.db.delete(users).where(eq(users.id, userId));
    }
  }
});

afterAll(async () => {
  await connection.pool.end();
});

async function createOwner(): Promise<string> {
  const id = randomUUID();
  createdUserIds.push(id);
  await connection.db.insert(users).values({
    id,
    name: "Extraction Schema Test",
    email: `${id}@example.test`,
  });
  return id;
}

async function createScrape(userId: string, id = randomUUID()) {
  await connection.db.insert(scrapes).values({
    id,
    userId,
    sourceUrl: "https://sample.example/",
    domain: "sample.example",
    mode: "html",
    request: {
      url: "https://sample.example/",
      mode: "html",
      settings: { waitMs: 0, includeIframes: false },
    },
    status: "queued",
  });
  return id;
}

describe("PostgreSQL extraction schema", () => {
  it("creates the extraction tables with required columns", async () => {
    const result = await connection.pool.query<{ table_name: string; column_name: string }>(
      "select table_name, column_name from information_schema.columns where table_schema = 'public'",
    );
    const columns = new Map<string, string[]>();
    for (const row of result.rows) {
      const list = columns.get(row.table_name) ?? [];
      list.push(row.column_name);
      columns.set(row.table_name, list);
    }
    expect(columns.get("scrapes")).toEqual(
      expect.arrayContaining([
        "id",
        "user_id",
        "source_url",
        "domain",
        "mode",
        "status",
        "request",
        "metadata",
        "job_token",
        "lease_expires_at",
        "job_attempts",
        "deleted_at",
        "created_at",
        "updated_at",
      ]),
    );
    expect(columns.get("scrapes")).not.toContain("html");
    expect(columns.get("scrapes")).not.toContain("preview_html");
    expect(columns.get("scrape_pages")).toEqual(
      expect.arrayContaining([
        "id",
        "scrape_id",
        "user_id",
        "url",
        "parent_url",
        "depth",
        "status",
        "title",
        "http_status",
        "content",
        "error",
      ]),
    );
    expect(columns.get("scrape_images")).toEqual(
      expect.arrayContaining([
        "id",
        "scrape_id",
        "user_id",
        "url",
        "page_url",
        "artifact_id",
        "failure_code",
        "http_status",
        "format",
        "width",
        "height",
        "classification",
        "evidence",
        "status",
        "error",
      ]),
    );
    expect(columns.get("scrape_images")).not.toContain("body");
    expect(columns.get("scrape_documents")).toEqual(
      expect.arrayContaining([
        "id",
        "scrape_id",
        "user_id",
        "version",
        "design_md",
        "model_version",
        "created_at",
      ]),
    );
    expect(columns.get("scrape_artifacts")).toEqual(
      expect.arrayContaining([
        "id",
        "scrape_id",
        "user_id",
        "kind",
        "storage_key",
        "content_type",
        "byte_length",
        "sha256",
        "status",
      ]),
    );
    expect(columns.get("scrape_artifact_deletions")).toEqual(
      expect.arrayContaining([
        "id",
        "artifact_id",
        "scrape_id",
        "user_id",
        "storage_key",
        "reason",
        "state",
        "attempts",
        "last_error",
        "completed_at",
      ]),
    );
  });

  it("enforces composite ownership on pages, images, documents and artifacts", async () => {
    const owner = await createOwner();
    const other = await createOwner();
    const scrapeId = await createScrape(owner);
    await expect(
      connection.db.insert(scrapePages).values({
        scrapeId,
        userId: other,
        url: "https://sample.example/a",
        depth: 0,
      }),
    ).rejects.toThrow();
    await expect(
      connection.db.insert(scrapeArtifacts).values({
        scrapeId,
        userId: other,
        kind: "html",
        storageKey: `key-${randomUUID()}`,
        contentType: "text/html",
        byteLength: 10,
        sha256: "a".repeat(64),
      }),
    ).rejects.toThrow();
  });

  it("enforces uniqueness and bounds on extraction records", async () => {
    const owner = await createOwner();
    const scrapeId = await createScrape(owner);
    await connection.db.insert(scrapePages).values({
      scrapeId,
      userId: owner,
      url: "https://sample.example/unique",
      depth: 0,
    });
    await expect(
      connection.db.insert(scrapePages).values({
        scrapeId,
        userId: owner,
        url: "https://sample.example/unique",
        depth: 1,
      }),
    ).rejects.toThrow();

    await connection.db.insert(scrapeDocuments).values({
      scrapeId,
      userId: owner,
      version: 1,
      designMd: "# Design",
    });
    await expect(
      connection.db.insert(scrapeDocuments).values({
        scrapeId,
        userId: owner,
        version: 1,
        designMd: "# Duplicate",
      }),
    ).rejects.toThrow();

    await expect(
      connection.db.insert(scrapeArtifacts).values({
        scrapeId,
        userId: owner,
        kind: "html",
        storageKey: `key-${randomUUID()}`,
        contentType: "text/html",
        byteLength: 10,
        sha256: "not-a-hash",
      }),
    ).rejects.toThrow();

    const imageArtifactId = randomUUID();
    await connection.db.insert(scrapeArtifacts).values({
      id: imageArtifactId,
      scrapeId,
      userId: owner,
      kind: "image",
      storageKey: `key-${randomUUID()}`,
      contentType: "image/png",
      byteLength: 10,
      sha256: "b".repeat(64),
    });
    await connection.db.insert(scrapeImages).values({
      scrapeId,
      userId: owner,
      url: "https://sample.example/a.png",
      pageUrl: "https://sample.example/",
      artifactId: imageArtifactId,
      evidence: { sources: ["img"], alt: null },
      status: "completed",
    });
    await expect(
      connection.db.insert(scrapeImages).values({
        scrapeId,
        userId: owner,
        url: "https://sample.example/a.png",
        pageUrl: "https://sample.example/",
        evidence: { sources: ["img"], alt: null },
      }),
    ).rejects.toThrow();
  });

  it("cascades extraction rows when the scrape or owner is deleted", async () => {
    const owner = await createOwner();
    const scrapeId = await createScrape(owner);
    const artifactId = randomUUID();
    await connection.db.insert(scrapePages).values({
      scrapeId,
      userId: owner,
      url: "https://sample.example/cascade",
      depth: 0,
    });
    await connection.db.insert(scrapeArtifacts).values({
      id: artifactId,
      scrapeId,
      userId: owner,
      kind: "html",
      storageKey: `key-${randomUUID()}`,
      contentType: "text/html",
      byteLength: 10,
      sha256: "c".repeat(64),
      status: "active",
    });
    await connection.db.insert(scrapeArtifactDeletions).values({
      artifactId,
      scrapeId,
      userId: owner,
      storageKey: `key-${randomUUID()}`,
      reason: "scrape-delete",
    });
    await connection.db.insert(rateLimits).values({
      userId: owner,
      action: "api_call",
      windowStart: new Date(),
      count: 1,
    });

    await connection.db.delete(users).where(eq(users.id, owner));
    createdUserIds.splice(createdUserIds.indexOf(owner), 1);

    const remainingScrapes = await connection.db
      .select()
      .from(scrapes)
      .where(eq(scrapes.userId, owner));
    expect(remainingScrapes).toHaveLength(0);
    const remainingPages = await connection.db
      .select()
      .from(scrapePages)
      .where(eq(scrapePages.userId, owner));
    expect(remainingPages).toHaveLength(0);
    const remainingArtifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.userId, owner));
    expect(remainingArtifacts).toHaveLength(0);
    // Durable deletion records survive owner/artifact removal with the storage key intact.
    const remainingDeletions = await connection.db
      .select()
      .from(scrapeArtifactDeletions)
      .where(eq(scrapeArtifactDeletions.userId, owner));
    expect(remainingDeletions).toHaveLength(1);
    expect(remainingDeletions[0]?.artifactId).toBeNull();
    expect(remainingDeletions[0]?.storageKey.length).toBeGreaterThan(0);
  });
});
