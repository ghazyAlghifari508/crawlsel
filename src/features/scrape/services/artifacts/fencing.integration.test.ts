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
import { readArtifact, writeArtifact } from "~/features/scrape/services/artifacts/service";
import { claimScrapeJob } from "~/features/scrape/services/jobs/claim";
import type { ScrapeJobClaim } from "~/features/scrape/services/jobs/lease";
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
  await connection.db.insert(users).values({ id, name: "Fence Test", email: `${id}@example.test` });
  return id;
}

async function queuedScrape(userId: string): Promise<string> {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: "https://sample.example/",
      domain: "sample.example",
      mode: "html",
      request: parseScrapeRequest({ url: "https://sample.example/", mode: "html" }),
      status: "queued",
      metadata: { mode: "html", stage: "queued", progress: 15 },
    })
    .returning({ id: scrapes.id });
  if (!row) throw new Error("Expected scrape");
  return row.id;
}

async function store(): Promise<FileSystemArtifactStore> {
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-artifact-fence-"));
  temporaryDirectories.push(directory);
  return new FileSystemArtifactStore(directory);
}

describe("fenced artifact writes", () => {
  it("accepts a live claim and rejects stale or mismatched claims without leftovers", async () => {
    const userId = await owner();
    const scrapeId = await queuedScrape(userId);
    const fs = await store();
    const claim = await claimScrapeJob(connection.db);
    if (!claim) throw new Error("Expected claim");
    expect(claim.id).toBe(scrapeId);

    const accepted = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "html",
      contentType: "text/html; charset=utf-8",
      body: new TextEncoder().encode("<html><body>live</body></html>"),
      claim,
    });
    expect(accepted.status).toBe("active");

    const stale: ScrapeJobClaim = { ...claim, token: "stale-token" };
    await expect(
      writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "preview_html",
        contentType: "text/html",
        body: new TextEncoder().encode("<html><body>stale</body></html>"),
        claim: stale,
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED", failureReason: "lease-lost" });

    const otherUser = await owner();
    await expect(
      writeArtifact(connection.db, fs, {
        userId: otherUser,
        scrapeId,
        kind: "preview_html",
        contentType: "text/html",
        body: new TextEncoder().encode("<html><body>foreign</body></html>"),
        claim: { ...claim, userId: otherUser },
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED", failureReason: "lease-lost" });

    const rows = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, scrapeId));
    expect(rows.filter((row) => row.status === "active")).toHaveLength(1);
    expect(rows.filter((row) => row.kind === "preview_html")).toHaveLength(0);
  });

  it("rejects corrupted artifact metadata content types on read", async () => {
    const userId = await owner();
    const scrapeId = await queuedScrape(userId);
    const fs = await store();
    const key = `${userId}/${scrapeId}/screenshot/corrupt.jpg`;
    await fs.put({
      key,
      body: new TextEncoder().encode("<html>not an image</html>"),
      contentType: "text/html",
    });
    await connection.db.insert(scrapeArtifacts).values({
      scrapeId,
      userId,
      kind: "screenshot",
      storageKey: key,
      contentType: "text/html",
      byteLength: 27,
      sha256: "a".repeat(64),
      status: "active",
    });
    const [row] = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.storageKey, key));
    if (!row) throw new Error("Expected artifact row");
    await expect(
      readArtifact(connection.db, fs, { artifactId: row.id, userId, scrapeId }),
    ).rejects.toMatchObject({ code: "ARTIFACT_INVALID" });
  });
});
