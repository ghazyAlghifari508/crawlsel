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
import { scrapes, users } from "~/db/schema";
import {
  createHandlerRegistry,
  type ExtractionHandler,
} from "~/features/scrape/services/jobs/handlers";
import { parseScrapeRequest } from "~/features/scrape/types/request";
import { ExtractionError } from "~/lib/errors";
import { createLogger } from "~/lib/logger";
import { FileSystemArtifactStore } from "~/lib/storage/fs-store";
import { startWorkerLoop, type WorkerLoopOptions } from "~/worker/worker-loop";

const connection = createDatabase(getTestDatabaseUrl());
const migrationsFolder = fileURLToPath(new URL("../../migrations", import.meta.url));
const createdUserIds: string[] = [];
const temporaryDirectories: string[] = [];
const runningLoops: Array<{ controller: AbortController; done: Promise<unknown> }> = [];

beforeAll(async () => {
  await migrate(connection.db, { migrationsFolder });
});

afterEach(async () => {
  for (const running of runningLoops.splice(0)) {
    running.controller.abort();
    await running.done.catch(() => undefined);
  }
  while (createdUserIds.length > 0) {
    const id = createdUserIds.pop();
    if (id) await connection.db.delete(users).where(eq(users.id, id));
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
    .values({ id, name: "Worker Test", email: `${id}@example.test` });
  return id;
}

async function queuedJob(userId: string, mode: "html" | "design" | "crawl" | "images" = "html") {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: "https://sample.example/",
      domain: "sample.example",
      mode,
      request: parseScrapeRequest({ url: "https://sample.example/", mode }),
      status: "queued",
      metadata: { mode, stage: "queued", progress: 15 },
    })
    .returning();
  if (!row) throw new Error("Expected queued job");
  return row;
}

async function readJob(id: string) {
  const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, id));
  if (!row) throw new Error("Expected job");
  return row;
}

async function waitFor(
  predicate: () => Promise<boolean>,
  { timeoutMs = 8_000, intervalMs = 20 } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error("Timed out waiting for condition");
}

async function store(): Promise<FileSystemArtifactStore> {
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-worker-"));
  temporaryDirectories.push(directory);
  return new FileSystemArtifactStore(directory);
}

function logger() {
  return createLogger({ level: "error", sink: () => undefined });
}

async function start(
  handlers: Record<string, ExtractionHandler>,
  overrides: Partial<WorkerLoopOptions> = {},
) {
  const controller = new AbortController();
  const loop = startWorkerLoop({
    db: connection.db,
    registry: createHandlerRegistry(handlers),
    artifacts: await store(),
    acquireBrowser: async () => {
      throw new ExtractionError("CAPTURE_FAILED", "No browser in this test.");
    },
    logger: logger(),
    signal: controller.signal,
    pollMs: 10,
    heartbeatMs: 50,
    leaseMs: 1_000,
    ...overrides,
  });
  runningLoops.push({ controller, done: loop.done });
  return { loop, controller };
}

describe("worker lifecycle with deterministic test handlers", () => {
  it("claims a job, runs its mode handler, and persists completion", async () => {
    const userId = await owner();
    const job = await queuedJob(userId);
    const seen: string[] = [];
    const { loop, controller } = await start({
      html: async (context) => {
        seen.push(context.scrape.id);
        await context.updater({ status: "capturing", metadata: { activity: "Capturing DOM" } });
        await context.updater.complete({ htmlBytes: 42 });
      },
    });
    await waitFor(async () => (await readJob(job.id)).status === "completed");
    controller.abort();
    const stats = await loop.done;
    expect(stats.completed).toBe(1);
    expect(seen).toEqual([job.id]);
    const row = await readJob(job.id);
    expect(row).toMatchObject({ status: "completed", jobToken: null, leaseExpiresAt: null });
    expect(row.metadata).toMatchObject({ stage: "completed", progress: 100, htmlBytes: 42 });
  });

  it("fails unimplemented modes explicitly instead of fabricating results", async () => {
    const userId = await owner();
    const job = await queuedJob(userId, "design");
    const { loop, controller } = await start({});
    await waitFor(async () => (await readJob(job.id)).status === "failed");
    controller.abort();
    const stats = await loop.done;
    expect(stats.failed).toBe(1);
    const row = await readJob(job.id);
    expect(row.metadata).toMatchObject({
      errorDetail: "UNSUPPORTED_MODE",
      errorSource: "internal",
      failureReason: "unsupported-mode",
      failedAtStage: "queued",
    });
  });

  it("classifies handler errors, keeps failure evidence, and clears the claim", async () => {
    const userId = await owner();
    const job = await queuedJob(userId);
    const { loop, controller } = await start({
      html: async (context) => {
        await context.updater({ status: "capturing" });
        throw new ExtractionError("WEBSITE_RATE_LIMITED", "Too many requests", {
          retryAfterSeconds: 12,
          httpStatus: 429,
        });
      },
    });
    await waitFor(async () => (await readJob(job.id)).status === "failed");
    controller.abort();
    await loop.done;
    const row = await readJob(job.id);
    expect(row.jobToken).toBeNull();
    expect(row.metadata).toMatchObject({
      errorDetail: "WEBSITE_RATE_LIMITED",
      errorSource: "website",
      failureReason: "rate-limited",
      failedAtStage: "capturing",
      retryAfterSeconds: 12,
      httpStatus: 429,
    });
  });

  it("times out a stuck handler through the abort signal", async () => {
    const userId = await owner();
    const job = await queuedJob(userId);
    let observedAbort = false;
    const { loop, controller } = await start(
      {
        html: async (context) => {
          await new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              observedAbort = true;
              resolve();
            });
            setTimeout(resolve, 5_000);
          });
          if (context.signal.aborted) {
            throw new Error("aborted");
          }
          await context.updater.complete();
        },
      },
      { jobTimeoutMs: 1_000 },
    );
    await waitFor(async () => (await readJob(job.id)).status === "failed", { timeoutMs: 10_000 });
    controller.abort();
    const stats = await loop.done;
    expect(observedAbort).toBe(true);
    expect(stats.timedOut).toBeGreaterThanOrEqual(1);
    const row = await readJob(job.id);
    expect(row.metadata).toMatchObject({ errorDetail: "JOB_TIMEOUT", failedAtStage: "queued" });
  }, 20_000);

  it("bounds concurrency to the configured pool size", async () => {
    const userId = await owner();
    const jobs = await Promise.all([queuedJob(userId), queuedJob(userId), queuedJob(userId)]);
    let active = 0;
    let maxActive = 0;
    const { loop, controller } = await start(
      {
        html: async (context) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await context.updater({ status: "capturing" });
          await new Promise((resolve) => setTimeout(resolve, 80));
          active -= 1;
          await context.updater.complete();
        },
      },
      { concurrency: 2 },
    );
    await waitFor(async () =>
      (await Promise.all(jobs.map((job) => readJob(job.id)))).every(
        (row) => row.status === "completed",
      ),
    );
    controller.abort();
    await loop.done;
    expect(maxActive).toBe(2);
  });

  it("stops claiming on shutdown, aborts in-flight work, and drains", async () => {
    const userId = await owner();
    const first = await queuedJob(userId);
    const second = await queuedJob(userId);
    let started = 0;
    const { loop, controller } = await start(
      {
        html: async (context) => {
          started += 1;
          if (started === 1) {
            await new Promise<void>((resolve) => {
              context.signal.addEventListener("abort", () => resolve());
              setTimeout(resolve, 5_000);
            });
            throw new Error("stopped");
          }
          await context.updater({ status: "capturing" });
          await context.updater.complete();
        },
      },
      { concurrency: 1, jobTimeoutMs: 60_000 },
    );
    await waitFor(async () => (await readJob(first.id)).jobToken !== null);
    controller.abort();
    const stats = await loop.done;
    expect(stats.timedOut).toBe(1);
    expect((await readJob(second.id)).status).toBe("queued");
    expect(started).toBe(1);
  }, 20_000);

  it("keeps a live lease renewed while a handler runs", async () => {
    const userId = await owner();
    const job = await queuedJob(userId);
    let heartbeatDuringRun: string | undefined;
    const { loop, controller } = await start(
      {
        html: async (context) => {
          await context.updater({ status: "capturing" });
          await new Promise((resolve) => setTimeout(resolve, 350));
          const [current] = await connection.db
            .select()
            .from(scrapes)
            .where(eq(scrapes.id, job.id));
          heartbeatDuringRun = current?.metadata.workerHeartbeatAt;
          await context.updater.complete();
        },
      },
      { heartbeatMs: 40, leaseMs: 200 },
    );
    await waitFor(async () => (await readJob(job.id)).status === "completed");
    controller.abort();
    await loop.done;
    const row = await readJob(job.id);
    expect(heartbeatDuringRun).toBeTypeOf("string");
    expect(Date.parse(heartbeatDuringRun ?? "")).toBeGreaterThan(row.createdAt.getTime());
  });

  it("refuses to commit when another worker owns the lease", async () => {
    const userId = await owner();
    const job = await queuedJob(userId);
    let writeRejected = false;
    const { loop, controller } = await start(
      {
        html: async (context) => {
          // Simulate lease expiry and a competing claim from another worker.
          await connection.db
            .update(scrapes)
            .set({
              jobToken: "other-worker",
              leaseExpiresAt: new Date(Date.now() + 60_000),
            })
            .where(eq(scrapes.id, job.id));
          try {
            await context.updater({ metadata: { activity: "stale" } });
          } catch (error) {
            writeRejected =
              error instanceof ExtractionError && error.failureReason === "lease-lost";
            throw error;
          }
        },
      },
      { leaseMs: 60_000 },
    );
    await waitFor(async () => writeRejected);
    controller.abort();
    const stats = await loop.done;
    expect(stats.leaseLost).toBe(1);
    const row = await readJob(job.id);
    expect(row.status).not.toBe("completed");
    expect(row.metadata.activity).toBeUndefined();
  });
});
