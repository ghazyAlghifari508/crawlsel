import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { scrapeArtifactDeletions, scrapeArtifacts, scrapes, users } from "~/db/schema";
import {
  deleteArtifact,
  processArtifactDeletions,
  readArtifact,
  sweepOrphanedPendingArtifacts,
  writeArtifact,
} from "~/features/scrape/services/artifacts/service";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import { FileSystemArtifactStore } from "~/lib/storage/fs-store";

const connection = createDatabase(getTestDatabaseUrl());
const migrationsFolder = fileURLToPath(new URL("../../../../../migrations", import.meta.url));
const createdUserIds: string[] = [];
const temporaryDirectories: string[] = [];

beforeAll(async () => {
  await migrate(connection.db, { migrationsFolder });
});

afterEach(async () => {
  while (createdUserIds.length > 0) {
    const id = createdUserIds.pop();
    if (id) {
      // The deletion outbox deliberately survives owner deletion, so tests
      // clear their own entries to stay isolated.
      await connection.db
        .delete(scrapeArtifactDeletions)
        .where(eq(scrapeArtifactDeletions.userId, id));
      await connection.db.delete(users).where(eq(users.id, id));
    }
  }
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

afterAll(async () => {
  await connection.pool.end();
});

async function owner(): Promise<string> {
  const id = randomUUID();
  createdUserIds.push(id);
  await connection.db
    .insert(users)
    .values({ id, name: "Artifact Test", email: `${id}@example.test` });
  return id;
}

async function scrapeFor(userId: string): Promise<string> {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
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
      metadata: { mode: "html", stage: "queued", progress: 15 },
    })
    .returning({ id: scrapes.id });
  if (!row) throw new Error("Expected scrape");
  return row.id;
}

async function store(): Promise<FileSystemArtifactStore> {
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-artifact-service-"));
  temporaryDirectories.push(directory);
  return new FileSystemArtifactStore(directory);
}

const html = (value: string) => new TextEncoder().encode(`<html><body>${value}</body></html>`);

describe("owner-scoped artifact service", () => {
  it("writes pending then active rows and reads back integrity-checked content", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    const row = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html; charset=utf-8",
      body: html("one"),
    });
    expect(row).toMatchObject({
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html",
      status: "active",
      byteLength: html("one").byteLength,
    });
    const read = await readArtifact(connection.db, fs, { artifactId: row.id, userId, scrapeId });
    expect(new TextDecoder().decode(read.body)).toContain("one");
    expect(read.row.sha256).toBe(row.sha256);

    const other = await owner();
    await expect(
      readArtifact(connection.db, fs, { artifactId: row.id, userId: other }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
    await expect(
      readArtifact(connection.db, fs, { artifactId: row.id, userId, scrapeId: randomUUID() }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
  });

  it("rejects wrong content types, empty bodies, oversized bodies and foreign scrapes", async () => {
    const userId = await owner();
    const other = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "screenshot",
        contentType: "text/html",
        body: html("x"),
      }),
    ).rejects.toMatchObject({ code: "ARTIFACT_INVALID" });
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "html",
        contentType: "text/html",
        body: new Uint8Array(),
      }),
    ).rejects.toMatchObject({ code: "ARTIFACT_INVALID" });
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "html",
        contentType: "text/html",
        body: new Uint8Array(10_000_001),
      }),
    ).rejects.toMatchObject({ code: "ARTIFACT_TOO_LARGE" });
    await expect(
      writeArtifact(connection.db, fs, {
        userId: other,
        scrapeId,
        kind: "html",
        contentType: "text/html",
        body: html("hijack"),
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
  });

  it("marks failed writes, cleans the object, and records the durable deletion entry", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    const failingStore: ArtifactStore = {
      name: "fs",
      put: async () => {
        throw new Error("disk full");
      },
      get: (key) => fs.get(key),
      delete: (key) => fs.delete(key),
      list: (prefix, limit) => fs.list(prefix, limit),
    };
    await expect(
      writeArtifact(connection.db, failingStore, {
        userId,
        scrapeId,
        kind: "html",
        contentType: "text/html",
        body: html("will-fail"),
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
    const rows = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, scrapeId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("failed");
    const outbox = await connection.db
      .select()
      .from(scrapeArtifactDeletions)
      .where(eq(scrapeArtifactDeletions.artifactId, rows[0]?.id ?? ""));
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.state).toBe("pending");
  });

  it("deletes owned artifacts, enqueues the outbox, and drains it idempotently", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    const row = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html",
      body: html("delete-me"),
    });
    const other = await owner();
    expect(await deleteArtifact(connection.db, fs, { artifactId: row.id, userId: other })).toBe(
      false,
    );
    expect(await deleteArtifact(connection.db, fs, { artifactId: row.id, userId })).toBe(true);
    const [deleted] = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.id, row.id));
    expect(deleted?.status).toBe("deleted");
    expect(await fs.get(row.storageKey)).toBeNull();
    // Other pending entries may exist from earlier tests in this file (the
    // outbox is a global work queue); drain until empty and assert this row's
    // entry is completed exactly once.
    const firstDrain = await processArtifactDeletions(connection.db, fs);
    expect(firstDrain.failed).toBe(0);
    expect(firstDrain.processed).toBeGreaterThanOrEqual(1);
    expect(await processArtifactDeletions(connection.db, fs)).toEqual({ processed: 0, failed: 0 });
    expect(await deleteArtifact(connection.db, fs, { artifactId: row.id, userId })).toBe(false);
  });

  it("retries failed outbox deletions with attempt bookkeeping", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    const row = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html",
      body: html("outbox"),
    });
    await deleteArtifact(connection.db, fs, { artifactId: row.id, userId });
    const failingStore: ArtifactStore = {
      name: "fs",
      put: (input) => fs.put(input),
      get: (key) => fs.get(key),
      delete: async () => {
        throw new Error("unavailable");
      },
      list: (prefix, limit) => fs.list(prefix, limit),
    };
    expect(await processArtifactDeletions(connection.db, failingStore)).toEqual({
      processed: 0,
      failed: 1,
    });
    const [entry] = await connection.db
      .select()
      .from(scrapeArtifactDeletions)
      .where(eq(scrapeArtifactDeletions.artifactId, row.id));
    expect(entry).toMatchObject({ state: "pending", attempts: 1, lastError: "unavailable" });
  });

  it("reclaims pending rows left by a crashed writer", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    await connection.db.insert(scrapeArtifacts).values({
      scrapeId,
      userId,
      kind: "html",
      storageKey: `${userId}/${scrapeId}/html/orphan.html`,
      contentType: "text/html",
      byteLength: 5,
      sha256: "a".repeat(64),
      status: "pending",
      createdAt: new Date("2020-01-01T00:00:00Z"),
    });
    await fs.put({
      key: `${userId}/${scrapeId}/html/orphan.html`,
      body: new Uint8Array([1, 2, 3, 4, 5]),
      contentType: "text/html",
    });
    expect(
      await sweepOrphanedPendingArtifacts(connection.db, fs, new Date("2025-01-01T00:00:00Z")),
    ).toBe(1);
    expect(await fs.get(`${userId}/${scrapeId}/html/orphan.html`)).toBeNull();
    const rows = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, scrapeId));
    expect(rows[0]).toMatchObject({ status: "failed", failureReason: "orphan-cleanup" });
    expect(
      await sweepOrphanedPendingArtifacts(connection.db, fs, new Date("2025-01-01T00:00:00Z")),
    ).toBe(0);
  });

  it("enforces per-scrape and per-owner artifact quotas", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const otherScrapeId = await scrapeFor(userId);
    const fs = await store();
    await connection.db.insert(scrapeArtifacts).values({
      scrapeId,
      userId,
      kind: "html",
      storageKey: `${userId}/${scrapeId}/html/quota.html`,
      contentType: "text/html",
      byteLength: 99_999_990,
      sha256: "a".repeat(64),
      status: "active",
    });
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "html",
        contentType: "text/html",
        body: html("over-quota"),
      }),
    ).rejects.toMatchObject({ code: "ARTIFACT_TOO_LARGE" });

    // Owner quota: the other scrape pushes the owner total past 500 MB, while
    // this scrape stays under its own 100 MB quota.
    await connection.db.insert(scrapeArtifacts).values({
      scrapeId: otherScrapeId,
      userId,
      kind: "html",
      storageKey: `${userId}/${otherScrapeId}/html/quota.html`,
      contentType: "text/html",
      byteLength: 400_000_010,
      sha256: "b".repeat(64),
      status: "active",
    });
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "html",
        contentType: "text/html",
        body: html("owner-over-quota"),
      }),
    ).rejects.toMatchObject({ code: "ARTIFACT_TOO_LARGE" });
  });
});
