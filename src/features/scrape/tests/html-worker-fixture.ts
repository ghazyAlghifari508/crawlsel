import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { scrapeArtifactDeletions, scrapes, users } from "~/db/schema";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import type { BrowserLease } from "~/features/scrape/services/capture/provider";
import type { CaptureSessionResult } from "~/features/scrape/services/capture/session";
import type { ExtractionHandler } from "~/features/scrape/services/jobs/handlers";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { createLogger } from "~/lib/logger";
import { resetRateLimit } from "~/lib/rate-limit";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import { FileSystemArtifactStore } from "~/lib/storage/fs-store";
import { startWorkerLoop } from "~/worker/worker-loop";

export const SAMPLE_HTML =
  "<!DOCTYPE html><html><head><title>Sample Page</title></head><body><h1>Sample Heading</h1><p>Enough readable text content for extraction.</p><script>window.tracked=1;</script></body></html>";

export function captureResult(
  url: string,
  overrides: Partial<CaptureSessionResult> = {},
): CaptureSessionResult {
  return {
    finalUrl: url,
    title: "Captured Title",
    httpStatus: 200,
    resourceLoadTimedOut: false,
    html: SAMPLE_HTML,
    stats: { requests: 1, bytes: 200, assetFailures: 0, blockedRequests: 0 },
    viewport: { width: 1440, height: 900 },
    durationMs: 25,
    ...overrides,
  };
}

export function htmlBody(
  url = "https://sample.example/",
  settings: { waitMs?: number; includeIframes?: boolean } = {},
) {
  return {
    url,
    mode: "html" as const,
    settings: {
      waitMs: settings.waitMs ?? 0,
      includeIframes: settings.includeIframes ?? false,
    },
  };
}

async function readJob(connection: ReturnType<typeof createDatabase>, id: string) {
  const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, id));
  if (!row) throw new Error("Expected job");
  return row;
}

export async function waitFor(
  predicate: () => Promise<boolean>,
  { timeoutMs = 8_000, intervalMs = 20 } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    // Polling a real worker transition has no deterministic clock seam.
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error("Timed out waiting for condition");
}

export interface StartLoopInput {
  handlers: Record<string, ExtractionHandler>;
  store: ArtifactStore;
  acquireBrowser?: () => Promise<BrowserLease>;
  pollMs?: number;
  jobTimeoutMs?: number;
}

export function createHtmlWorkerFixture() {
  const connection = createDatabase(getTestDatabaseUrl());
  const migrationsFolder = fileURLToPath(new URL("../../../../migrations", import.meta.url));
  const createdUserIds: string[] = [];
  const temporaryDirectories: string[] = [];
  const runningLoops: Array<{ controller: AbortController; done: Promise<unknown> }> = [];
  const provider = new LocalChromiumProvider();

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
    await provider.close();
    await connection.pool.end();
  });

  return {
    connection,
    async owner(): Promise<string> {
      const id = randomUUID();
      createdUserIds.push(id);
      await connection.db
        .insert(users)
        .values({ id, name: "HTML Handler Test", email: `${id}@example.test` });
      return id;
    },
    async store(): Promise<FileSystemArtifactStore> {
      const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-html-handler-"));
      temporaryDirectories.push(directory);
      return new FileSystemArtifactStore(directory);
    },
    async startLoop(input: StartLoopInput) {
      const controller = new AbortController();
      const loop = startWorkerLoop({
        db: connection.db,
        registry: createHandlerRegistry(input.handlers),
        artifacts: input.store,
        acquireBrowser: input.acquireBrowser ?? (() => provider.acquire()),
        logger: createLogger({ level: "error", sink: () => undefined }),
        signal: controller.signal,
        pollMs: input.pollMs ?? 10,
        heartbeatMs: 50,
        leaseMs: 5_000,
        ...(input.jobTimeoutMs === undefined ? {} : { jobTimeoutMs: input.jobTimeoutMs }),
      });
      runningLoops.push({ controller, done: loop.done });
      return { loop, controller };
    },
    readJob: (id: string) => readJob(connection, id),
  };
}
