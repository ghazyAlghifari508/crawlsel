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
import { writeArtifact } from "~/features/scrape/services/artifacts/service";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { defaultSettingsForMode } from "~/features/scrape/types/settings";
import { resetRateLimit } from "~/lib/rate-limit";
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
      await resetRateLimit(connection.db, id).catch(() => undefined);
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
  await connection.db.insert(users).values({
    id,
    name: "Submission Test",
    email: `${id}@example.test`,
  });
  return id;
}

async function store(): Promise<FileSystemArtifactStore> {
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-submission-"));
  temporaryDirectories.push(directory);
  return new FileSystemArtifactStore(directory);
}

const htmlHandler = async () => {};

const request = (url = "https://sample.example/") => ({
  url,
  mode: "html",
  settings: { waitMs: 0, includeIframes: false },
});

describe("submission boundary", () => {
  it("rejects every mode while the production registry is empty", async () => {
    const userId = await owner();
    const registry = createHandlerRegistry({});
    for (const mode of ["design", "html", "crawl", "images"] as const) {
      await expect(
        submitScrapeJob({
          db: connection.db,
          registry,
          userId,
          body: { url: "https://sample.example/", mode },
        }),
      ).rejects.toMatchObject({ code: "UNSUPPORTED_MODE" });
    }
    const rows = await connection.db.select().from(scrapes).where(eq(scrapes.userId, userId));
    expect(rows).toHaveLength(0);
  });

  it("becomes usable for a mode as soon as its handler is registered", async () => {
    const userId = await owner();
    const registry = createHandlerRegistry({ html: htmlHandler });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: request(),
    });
    expect(submitted).toMatchObject({
      sourceUrl: "https://sample.example/",
      mode: "html",
      status: "queued",
    });
    await expect(
      submitScrapeJob({
        db: connection.db,
        registry,
        userId,
        body: {
          url: "https://other.example/",
          mode: "design",
          settings: defaultSettingsForMode("design"),
        },
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_MODE" });
  });

  it("validates the body before touching the queue", async () => {
    const userId = await owner();
    const registry = createHandlerRegistry({ html: htmlHandler });
    await expect(
      submitScrapeJob({
        db: connection.db,
        registry,
        userId,
        body: { url: "not a url", mode: "html" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      submitScrapeJob({
        db: connection.db,
        registry,
        userId,
        body: { ...request(), settings: { waitMs: 0, includeIframes: false, extra: true } },
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      submitScrapeJob({
        db: connection.db,
        registry,
        userId,
        body: { ...request(), mode: "video" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    const rows = await connection.db.select().from(scrapes).where(eq(scrapes.userId, userId));
    expect(rows).toHaveLength(0);
  });

  it("replays an idempotency key and deduplicates the same active job", async () => {
    const userId = await owner();
    const registry = createHandlerRegistry({ html: htmlHandler });
    const key = "submission-idempotency-key";
    const first = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: request(),
      idempotencyKey: key,
    });
    const replay = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: request(),
      idempotencyKey: key,
    });
    expect(replay.id).toBe(first.id);
    const duplicate = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: request(),
    });
    expect(duplicate.id).toBe(first.id);
  });

  it("keeps ownership and active-job limits per user", async () => {
    const userA = await owner();
    const userB = await owner();
    const registry = createHandlerRegistry({ html: htmlHandler });
    const a = await submitScrapeJob({
      db: connection.db,
      registry,
      userId: userA,
      body: request(),
    });
    const b = await submitScrapeJob({
      db: connection.db,
      registry,
      userId: userB,
      body: request(),
    });
    expect(b.id).not.toBe(a.id);
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, a.id));
    expect(row?.userId).toBe(userA);

    await submitScrapeJob({
      db: connection.db,
      registry,
      userId: userA,
      body: request("https://second.example/"),
    });
    await expect(
      submitScrapeJob({
        db: connection.db,
        registry,
        userId: userA,
        body: request("https://third.example/"),
      }),
    ).rejects.toMatchObject({ code: "QUEUE_CAPACITY" });
  });

  it("rejects a foreign owner id that has no account", async () => {
    const registry = createHandlerRegistry({ html: htmlHandler });
    await expect(
      submitScrapeJob({ db: connection.db, registry, userId: randomUUID(), body: request() }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });
  });

  it("leaves artifacts of a rejected submission untouched", async () => {
    const userId = await owner();
    const registry = createHandlerRegistry({});
    const fs = await store();
    const first = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: htmlHandler }),
      userId,
      body: request(),
    });
    await writeArtifact(connection.db, fs, {
      userId,
      scrapeId: first.id,
      kind: "html",
      contentType: "text/html; charset=utf-8",
      body: new TextEncoder().encode("<html></html>"),
    });
    await expect(
      submitScrapeJob({
        db: connection.db,
        registry,
        userId,
        body: request("https://second.example/"),
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_MODE" });
    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, first.id));
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]?.status).toBe("active");
  });
});
