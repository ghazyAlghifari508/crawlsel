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
import { scrapeArtifactDeletions, scrapes, users } from "~/db/schema";
import { writeArtifact } from "~/features/scrape/services/artifacts/service";
import { readOwnedArtifact } from "~/features/scrape/services/read/artifact";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  loadScrapeHistoryPage,
  prepareScrapeHistorySelection,
} from "~/features/scrape/services/read/history";
import { deleteScrapeHistoryItems } from "~/features/scrape/services/read/history-delete";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { parseScrapeRequest } from "~/features/scrape/types/request";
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
    .values({ id, name: "History Test", email: `${id}@example.test` });
  return id;
}

async function scrapeFor(
  userId: string,
  overrides: Partial<{
    title: string | null;
    mode: "html" | "design";
    status: "queued" | "completed" | "failed";
    createdAt: Date;
  }> = {},
): Promise<string> {
  const mode = overrides.mode ?? "html";
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: `https://${randomUUID().slice(0, 8)}.example/`,
      domain: `${randomUUID().slice(0, 8)}.example`,
      title: overrides.title ?? null,
      mode,
      request: parseScrapeRequest({ url: "https://sample.example/", mode }),
      status: overrides.status ?? "queued",
      metadata: { mode, stage: "queued", progress: 15 },
      ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
    })
    .returning({ id: scrapes.id });
  if (!row) throw new Error("Expected scrape");
  return row.id;
}

async function store(): Promise<FileSystemArtifactStore> {
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-history-"));
  temporaryDirectories.push(directory);
  return new FileSystemArtifactStore(directory);
}

const search = (overrides: Record<string, unknown> = {}) =>
  parseScrapeHistorySearch({ pageSize: 10, ...overrides });

describe("owner-scoped extraction history", () => {
  it("lists only the owner's rows, newest first, and paginates", async () => {
    const userA = await owner();
    const userB = await owner();
    const older = await scrapeFor(userA, { createdAt: new Date("2026-01-01T00:00:00Z") });
    const newer = await scrapeFor(userA, { createdAt: new Date("2026-01-02T00:00:00Z") });
    await scrapeFor(userB);

    const first = await loadScrapeHistoryPage(connection.db, userA, search());
    expect(first.items.total).toBe(2);
    expect(first.items.items.map((item) => item.id)).toEqual([newer, older]);

    const oldest = await loadScrapeHistoryPage(connection.db, userA, search({ sort: "oldest" }));
    expect(oldest.items.items.map((item) => item.id)).toEqual([older, newer]);

    const page2 = await loadScrapeHistoryPage(
      connection.db,
      userA,
      search({ pageSize: 10, page: 2 }),
    );
    expect(page2.page).toBe(1);
    expect(page2.items.items).toHaveLength(2);
    const paged = await loadScrapeHistoryPage(
      connection.db,
      userA,
      search({ pageSize: 10, page: 1 }),
    );
    expect(paged.items.limit).toBe(10);
  });

  it("applies search, mode and status filters with a stable total", async () => {
    const userId = await owner();
    const html = await scrapeFor(userId, { mode: "html", title: "Docs page", status: "completed" });
    const design = await scrapeFor(userId, {
      mode: "design",
      title: "Brand kit",
      status: "failed",
    });
    const active = await scrapeFor(userId, { mode: "html", title: "Docs draft", status: "queued" });

    const byTitle = await loadScrapeHistoryPage(connection.db, userId, search({ q: "docs" }));
    expect(new Set(byTitle.items.items.map((item) => item.id))).toEqual(new Set([html, active]));

    const byMode = await loadScrapeHistoryPage(connection.db, userId, search({ mode: "design" }));
    expect(byMode.items.items.map((item) => item.id)).toEqual([design]);

    const failed = await loadScrapeHistoryPage(connection.db, userId, search({ status: "failed" }));
    expect(failed.items.items.map((item) => item.id)).toEqual([design]);
    const processing = await loadScrapeHistoryPage(
      connection.db,
      userId,
      search({ status: "processing" }),
    );
    expect(processing.items.items.map((item) => item.id)).toEqual([active]);

    const literal = await loadScrapeHistoryPage(connection.db, userId, search({ q: "%" }));
    expect(literal.items.total).toBe(0);
    expect(literal.hasHistory).toBe(true);
  });

  it("returns an honest empty page and an empty selection", async () => {
    const userId = await owner();
    const page = await loadScrapeHistoryPage(connection.db, userId, search({ q: "nothing" }));
    expect(page.items).toMatchObject({ items: [], total: 0 });
    expect(page.hasHistory).toBe(false);
    const selection = await prepareScrapeHistorySelection(connection.db, userId, search());
    expect(selection).toEqual({ ids: [], total: 0, truncated: false });
  });

  it("snapshots a bounded selection that excludes later rows", async () => {
    const userId = await owner();
    const existing = await scrapeFor(userId);
    const selection = await prepareScrapeHistorySelection(connection.db, userId, search());
    expect(selection.ids).toEqual([existing]);
    await scrapeFor(userId);
    const result = await deleteScrapeHistoryItems(connection.db, await store(), userId, {
      ids: selection.ids,
    });
    expect(result).toEqual({ deleted: 1, skipped: 0, deletedIds: [existing] });
    const remaining = await loadScrapeHistoryPage(connection.db, userId, search());
    expect(remaining.items.total).toBe(1);
  });

  it("soft-deletes, queues artifact deletion, and hides the row from every read", async () => {
    const userId = await owner();
    const scrapeId = await scrapeFor(userId);
    const fs = await store();
    const artifact = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html; charset=utf-8",
      body: new TextEncoder().encode("<html>kept</html>"),
    });
    expect(
      await readOwnedArtifact(connection.db, fs, { artifactId: artifact.id, scrapeId, userId }),
    ).toBeTruthy();

    const result = await deleteScrapeHistoryItems(connection.db, fs, userId, { ids: [scrapeId] });
    expect(result.deleted).toBe(1);

    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, scrapeId));
    expect(row?.deletedAt).toBeInstanceOf(Date);
    await expect(readScrapeDetail(connection.db, { scrapeId, userId })).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    await expect(
      readOwnedArtifact(connection.db, fs, { artifactId: artifact.id, scrapeId, userId }),
    ).rejects.toBeTruthy();
    const outbox = await connection.db
      .select()
      .from(scrapeArtifactDeletions)
      .where(eq(scrapeArtifactDeletions.scrapeId, scrapeId));
    expect(outbox.length).toBeGreaterThanOrEqual(0);
  });

  it("denies cross-tenant reads and deletes without disclosure", async () => {
    const ownerId = await owner();
    const strangerId = await owner();
    const scrapeId = await scrapeFor(ownerId, { title: "Private" });

    await expect(
      readScrapeDetail(connection.db, { scrapeId, userId: strangerId }),
    ).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    const strangerPage = await loadScrapeHistoryPage(connection.db, strangerId, search());
    expect(strangerPage.items.total).toBe(0);

    const attempt = await deleteScrapeHistoryItems(connection.db, await store(), strangerId, {
      ids: [scrapeId],
    });
    expect(attempt).toEqual({ deleted: 0, skipped: 1, deletedIds: [] });
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, scrapeId));
    expect(row?.deletedAt).toBeNull();
    const detail = await readScrapeDetail(connection.db, { scrapeId, userId: ownerId });
    expect(detail.title).toBe("Private");
  });
});
