import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts } from "~/db/schema";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  createImageHandler,
  imageBody,
  imageWorkerFixture,
} from "~/features/scrape/tests/image-worker-fixture";
import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";

const { connection, owner, store, readJob, waitFor, submit, start } = imageWorkerFixture;

describe("Scrape Images retrieval security and storage boundaries", () => {
  it("allows a safe redirect and rejects private initial and redirect destinations", async () => {
    const userId = await owner();
    const fs = await store();
    const handler = createImageHandler();
    const submitted = await submit(userId, imageBody("/security"), handler);
    const { loop, controller } = await start(handler, fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "completed", {
      timeoutMs: 60_000,
    });
    controller.abort();
    await loop.done;

    expect(await readJob(submitted.id)).toMatchObject({
      status: "completed",
      metadata: {
        imageOutcome: "partial",
        discoveredImages: 4,
        processedImages: 4,
        savedImages: 1,
        failedResources: 3,
        pendingImages: 0,
      },
    });
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(detail.images.find((image) => image.url.endsWith("/redirect.png"))).toMatchObject({
      status: "completed",
      format: "png",
      artifactId: expect.any(String),
    });
    expect(
      detail.images.find((image) => image.url.endsWith("/redirect-private.png")),
    ).toMatchObject({
      status: "failed",
      failureCode: "PRIVATE_URL_BLOCKED",
      artifactId: null,
    });
    expect(
      detail.images.find((image) => image.url === "http://127.0.0.1/private.png"),
    ).toMatchObject({ status: "failed", failureCode: "PRIVATE_URL_BLOCKED", artifactId: null });
    expect(detail.images.find((image) => image.url.endsWith("/unsupported.tiff"))).toMatchObject({
      status: "failed",
      failureCode: "UNSUPPORTED_FORMAT",
      artifactId: null,
    });
    expect(detail.artifacts.filter((artifact) => artifact.kind === "image")).toHaveLength(1);
  }, 120_000);

  it("persists storage quota failures without creating image artifacts", async () => {
    const userId = await owner();
    const fs = await store();
    const handler = createImageHandler();
    const submitted = await submit(userId, imageBody("/quota"), handler);
    await connection.db.insert(scrapeArtifacts).values({
      scrapeId: submitted.id,
      userId,
      kind: "html",
      storageKey: `${userId}/${submitted.id}/html/quota.html`,
      contentType: "text/html",
      byteLength: SCRAPE_ARTIFACT_LIMITS.scrapeBytes,
      sha256: "a".repeat(64),
      status: "active",
    });

    const { loop, controller } = await start(handler, fs);
    await waitFor(
      async () => {
        const status = (await readJob(submitted.id)).status;
        return status === "completed" || status === "failed";
      },
      { timeoutMs: 60_000 },
    );
    controller.abort();
    await loop.done;

    expect(await readJob(submitted.id)).toMatchObject({
      status: "failed",
      metadata: {
        imageOutcome: "all-failed",
        discoveredImages: 2,
        processedImages: 2,
        savedImages: 0,
        failedResources: 2,
        pendingImages: 0,
      },
    });
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(detail.images).toHaveLength(2);
    expect(detail.images.every((image) => image.failureCode === "STORAGE_FAILED")).toBe(true);
    expect(detail.images.every((image) => image.artifactId === null)).toBe(true);
    expect(detail.artifacts.filter((artifact) => artifact.kind === "image")).toHaveLength(0);
    const artifacts = await connection.db
      .select({ status: scrapeArtifacts.status })
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(artifacts).toEqual([{ status: "active" }]);
  }, 120_000);
});
