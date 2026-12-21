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
import { scrapeArtifactDeletions, scrapeArtifacts, scrapePages, scrapes, users } from "~/db/schema";
import {
  processArtifactDeletions,
  writeArtifact,
} from "~/features/scrape/services/artifacts/service";
import { retryDesignSynthesis } from "~/features/scrape/services/design/enrichment-retry";
import { handlePreviewRequest } from "~/features/scrape/services/html/preview-http";
import { claimScrapeJob, renewScrapeClaim } from "~/features/scrape/services/jobs/claim";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import { createScrapeJobUpdater } from "~/features/scrape/services/jobs/update";
import { handleArtifactRequest } from "~/features/scrape/services/read/artifact-http";
import { readCrawlPage, readCrawlPages } from "~/features/scrape/services/read/crawl";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { loadScrapeHistoryPage } from "~/features/scrape/services/read/history";
import {
  deleteScrapeHistoryEntryWithCleanup,
  deleteScrapeHistoryItemsWithCleanup,
} from "~/features/scrape/services/read/history-delete";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { registeredModeRegistrations } from "~/features/scrape/services/workspace/mode-availability";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { describeScrapeModes } from "~/features/scrape/types/modes";
import { parseScrapeRequest } from "~/features/scrape/types/request";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { AuthenticationError } from "~/lib/errors";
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
      await connection.db
        .delete(scrapeArtifactDeletions)
        .where(eq(scrapeArtifactDeletions.userId, id));
      await connection.db.delete(users).where(eq(users.id, id));
    }
  }
  while (temporaryDirectories.length > 0) {
    const dir = temporaryDirectories.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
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
    .values({ id, name: "Lifecycle Test", email: `${id}@example.test` });
  return id;
}

async function createTempStore(): Promise<FileSystemArtifactStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "crawlsel-p08-"));
  temporaryDirectories.push(dir);
  return new FileSystemArtifactStore(dir);
}

async function insertScrape(
  userId: string,
  mode: ScrapeMode,
  overrides: Partial<{
    title: string;
    status: "queued" | "capturing" | "completed" | "failed";
    createdAt: Date;
  }> = {},
): Promise<string> {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: `https://${mode}.example.test/`,
      domain: `${mode}.example.test`,
      title: overrides.title ?? `${mode} title`,
      mode,
      request: parseScrapeRequest({ url: `https://${mode}.example.test/`, mode }),
      status: overrides.status ?? "completed",
      metadata: { mode, stage: overrides.status ?? "completed", progress: 100 },
      ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
    })
    .returning({ id: scrapes.id });
  if (!row) throw new Error("Expected scrape row");
  return row.id;
}

describe("Phase 08 history, fencing, outbox recovery, and 4-mode registration", () => {
  it("keeps all four production extraction handlers registered", () => {
    const registry = createProductionHandlerRegistry();
    const modes = describeScrapeModes(registeredModeRegistrations(registry));
    expect(modes.map((entry) => [entry.mode, entry.available])).toEqual([
      ["crawl", true],
      ["design", true],
      ["html", true],
      ["images", true],
    ]);
  });

  it("lists and filters history across all four modes and clamps out-of-range pages", async () => {
    const userId = await owner();
    await insertScrape(userId, "crawl", { createdAt: new Date("2026-01-01T00:00:00Z") });
    await insertScrape(userId, "design", { createdAt: new Date("2026-01-02T00:00:00Z") });
    await insertScrape(userId, "html", { createdAt: new Date("2026-01-03T00:00:00Z") });
    await insertScrape(userId, "images", { createdAt: new Date("2026-01-04T00:00:00Z") });

    const all = await loadScrapeHistoryPage(
      connection.db,
      userId,
      parseScrapeHistorySearch({ page: 5, pageSize: 10 }),
    );
    expect(all.page).toBe(1);
    expect(all.items.total).toBe(4);
    expect(all.items.items.map((item) => item.mode)).toEqual(["images", "html", "design", "crawl"]);

    for (const mode of ["crawl", "design", "html", "images"] as const) {
      const filtered = await loadScrapeHistoryPage(
        connection.db,
        userId,
        parseScrapeHistorySearch({ mode }),
      );
      expect(filtered.items.total).toBe(1);
      expect(filtered.items.items[0]?.mode).toBe(mode);
    }
  });

  it("handles repeated deletion idempotently and recovers failed outbox artifact deletions", async () => {
    const userId = await owner();
    const scrapeId = await insertScrape(userId, "html");
    const fs = await createTempStore();
    const artifact = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html; charset=utf-8",
      body: new TextEncoder().encode("<html><body>hello</body></html>"),
    });

    const flakyStore: ArtifactStore = {
      name: fs.name,
      put: (input) => fs.put(input),
      get: (key) => fs.get(key),
      list: (prefix, limit) => fs.list(prefix, limit),
      delete: async () => {
        throw new Error("storage offline");
      },
    };

    const outcome = await deleteScrapeHistoryEntryWithCleanup(
      connection.db,
      flakyStore,
      userId,
      scrapeId,
    );
    expect(outcome).toEqual({ deleted: true, cleanupPending: 1 });

    // Repeating deletion for the same scrape is a safe no-op.
    const repeat = await deleteScrapeHistoryEntryWithCleanup(connection.db, fs, userId, scrapeId);
    expect(repeat).toEqual({ deleted: false, cleanupPending: 0 });

    // The storage object still exists until outbox recovery drains with a working store.
    expect(await fs.get(artifact.storageKey)).not.toBeNull();
    const recovered = await processArtifactDeletions(connection.db, fs);
    expect(recovered).toEqual({ processed: 1, failed: 0 });
    expect(await fs.get(artifact.storageKey)).toBeNull();

    // Bulk deletion reports partial missing/foreign ids honestly.
    const secondId = await insertScrape(userId, "crawl");
    const foreignUser = await owner();
    const foreignId = await insertScrape(foreignUser, "design");
    const bulk = await deleteScrapeHistoryItemsWithCleanup(connection.db, fs, userId, {
      ids: [secondId, foreignId, "nonexistent-id"],
    });
    expect(bulk).toEqual({
      deleted: 1,
      skipped: 2,
      deletedIds: [secondId],
      cleanupPending: 0,
    });
  });

  it("prevents a stale active worker from reviving or mutating a deleted extraction", async () => {
    const userId = await owner();
    const registry = createProductionHandlerRegistry();
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: { url: "https://fencing.example.test/", mode: "html" },
    });
    const claim = await claimScrapeJob(connection.db);
    expect(claim?.id).toBe(submitted.id);
    if (!claim) throw new Error("Expected claim");

    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, submitted.id));
    if (!row) throw new Error("Expected claimed row");
    const updater = createScrapeJobUpdater(connection.db, row, claim);
    await updater({ status: "capturing", metadata: { activity: "Loading" } });

    const fs = await createTempStore();
    const deleteOutcome = await deleteScrapeHistoryEntryWithCleanup(
      connection.db,
      fs,
      userId,
      submitted.id,
    );
    expect(deleteOutcome.deleted).toBe(true);

    // Active worker lease renewal and writes must all fail once deletedAt is set.
    await expect(renewScrapeClaim(connection.db, claim)).resolves.toBe(false);
    await expect(updater({ status: "extracting" })).rejects.toMatchObject({
      code: "STORAGE_FAILED",
      failureReason: "lease-lost",
    });
    await expect(updater.complete({ htmlBytes: 50 })).resolves.toBe(false);
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId: submitted.id,
        kind: "html",
        contentType: "text/html; charset=utf-8",
        body: new TextEncoder().encode("<html>stale</html>"),
        claim,
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED", failureReason: "lease-lost" });

    // Deleted job cannot be claimed again or retried.
    expect(await claimScrapeJob(connection.db)).toBeNull();
    await expect(
      retryScrapeJob(connection.db, { scrapeId: submitted.id, userId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    const [stored] = await connection.db.select().from(scrapes).where(eq(scrapes.id, submitted.id));
    expect(stored?.deletedAt).toBeInstanceOf(Date);
    expect(stored?.status).toBe("capturing");
    const activeArtifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(activeArtifacts.filter((a) => a.status === "active")).toHaveLength(0);
  });

  it("enforces authentication and owner isolation across all private read and mutation boundaries", async () => {
    const ownerId = await owner();
    const strangerId = await owner();
    const crawlId = await insertScrape(ownerId, "crawl", { status: "completed" });
    const htmlId = await insertScrape(ownerId, "html", { status: "completed" });
    const designId = await insertScrape(ownerId, "design", { status: "completed" });
    const [pageRow] = await connection.db
      .insert(scrapePages)
      .values({
        scrapeId: crawlId,
        userId: ownerId,
        url: "https://crawl.example.test/",
        parentUrl: null,
        depth: 0,
        status: "completed",
        title: "Home",
        httpStatus: 200,
      })
      .returning({ id: scrapePages.id });
    if (!pageRow) throw new Error("Expected crawl page row");

    const fs = await createTempStore();
    const previewArtifact = await writeArtifact(connection.db, fs, {
      userId: ownerId,
      scrapeId: htmlId,
      kind: "preview_html",
      contentType: "text/html; charset=utf-8",
      body: new TextEncoder().encode("<html>preview</html>"),
    });

    const unauthenticatedRequire = async () => {
      throw new AuthenticationError();
    };
    const previewDenied = await handlePreviewRequest(
      { id: htmlId },
      { requireUser: unauthenticatedRequire, db: connection.db, store: fs },
    );
    expect(previewDenied.status).toBe(401);

    const previewForeign = await handlePreviewRequest(
      { id: htmlId },
      { requireUser: async () => ({ id: strangerId }), db: connection.db, store: fs },
    );
    expect(previewForeign.status).toBe(404);

    const artifactDenied = await handleArtifactRequest(
      { id: htmlId, artifactId: previewArtifact.id },
      new Request(`http://localhost:3000/api/scrape/${htmlId}/artifact/${previewArtifact.id}`),
      { requireUser: unauthenticatedRequire, db: connection.db, store: fs },
    );
    expect(artifactDenied.status).toBe(401);

    const artifactForeign = await handleArtifactRequest(
      { id: htmlId, artifactId: previewArtifact.id },
      new Request(`http://localhost:3000/api/scrape/${htmlId}/artifact/${previewArtifact.id}`),
      { requireUser: async () => ({ id: strangerId }), db: connection.db, store: fs },
    );
    expect(artifactForeign.status).toBe(404);

    await expect(
      readCrawlPage(connection.db, { scrapeId: crawlId, userId: strangerId, pageId: pageRow.id }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      readCrawlPages(connection.db, { scrapeId: crawlId, userId: strangerId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      retryDesignSynthesis(connection.db, { scrapeId: designId, userId: strangerId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    // Soft-deleted record becomes immediately inaccessible to owner as well.
    await deleteScrapeHistoryEntryWithCleanup(connection.db, fs, ownerId, htmlId);
    await expect(
      readScrapeDetail(connection.db, { scrapeId: htmlId, userId: ownerId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    const previewDeleted = await handlePreviewRequest(
      { id: htmlId },
      { requireUser: async () => ({ id: ownerId }), db: connection.db, store: fs },
    );
    expect(previewDeleted.status).toBe(404);
  });
});
