import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts, scrapeImages } from "~/db/schema";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  captureWithImageFixture,
  createImageHandler,
  imageBody,
  imageWorkerFixture,
} from "~/features/scrape/tests/image-worker-fixture";
import { ExtractionError } from "~/lib/errors";

const { connection, owner, store, readJob, waitFor, submit, start, releasedLeases } =
  imageWorkerFixture;

describe("Scrape Images recovery and cleanup", () => {
  it("recovers an interrupted queued image row through a real retry", async () => {
    const userId = await owner();
    const fs = await store();
    let captureAttempt = 0;
    const handler = createImageHandler({
      capture: async (browser, options) => {
        const captured = await captureWithImageFixture(browser, options);
        captureAttempt += 1;
        if (captureAttempt === 1) throw new ExtractionError("WORKER_INTERRUPTED");
        return captured;
      },
    });
    const submitted = await submit(userId, imageBody("/retry"), handler);
    await connection.db.insert(scrapeImages).values({
      scrapeId: submitted.id,
      userId,
      url: "https://images.fixture.crawlsel.test/valid.png",
      pageUrl: "https://images.fixture.crawlsel.test/retry",
      evidence: { sources: ["img"], alt: "Company logo" },
      status: "queued",
    });
    const { loop, controller } = await start(handler, fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "failed", {
      timeoutMs: 30_000,
    });
    expect((await readJob(submitted.id)).metadata.errorDetail).toBe("WORKER_INTERRUPTED");
    const interruptedRows = await connection.db
      .select()
      .from(scrapeImages)
      .where(eq(scrapeImages.scrapeId, submitted.id));
    expect(interruptedRows).toHaveLength(1);
    expect(interruptedRows[0]).toMatchObject({ status: "queued", artifactId: null });

    await retryScrapeJob(connection.db, { scrapeId: submitted.id, userId });
    await waitFor(async () => (await readJob(submitted.id)).status === "completed", {
      timeoutMs: 30_000,
    });
    controller.abort();
    await loop.done;
    expect(await readJob(submitted.id)).toMatchObject({
      status: "completed",
      metadata: {
        imageOutcome: "complete",
        discoveredImages: 1,
        processedImages: 1,
        savedImages: 1,
        failedResources: 0,
        pendingImages: 0,
        duplicateCandidates: 0,
      },
    });
    const detail = await readScrapeDetail(connection.db, {
      scrapeId: submitted.id,
      userId,
    });
    expect(detail.images).toHaveLength(1);
    expect(detail.images[0]).toMatchObject({ status: "completed", format: "png" });
    expect(detail.images[0]?.artifactId).toBeTypeOf("string");
  }, 120_000);

  it("releases the browser lease and leaves no artifacts after timeout", async () => {
    const userId = await owner();
    const fs = await store();
    const before = releasedLeases();
    const submitted = await submit(userId, imageBody("/slow"));
    const { loop, controller } = await start(createImageHandler(), fs, 100);
    await waitFor(async () => (await readJob(submitted.id)).status === "failed", {
      timeoutMs: 15_000,
    });
    controller.abort();
    await loop.done;
    expect(await readJob(submitted.id)).toMatchObject({
      status: "failed",
      metadata: { errorDetail: "JOB_TIMEOUT" },
    });
    expect(releasedLeases()).toBe(before + 1);
    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(artifacts).toHaveLength(0);
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(detail.images).toHaveLength(0);
  }, 60_000);

  it("tags image discovery failures distinctly from capture failures", async () => {
    const userId = await owner();
    const fs = await store();
    const handler = createImageHandler({
      capture: async () => {
        throw new ExtractionError("CAPTURE_FAILED", "Image discovery could not be completed.", {
          failureReason: "image-discovery",
        });
      },
    });
    const submitted = await submit(userId, imageBody("/retry"), handler);
    const { loop, controller } = await start(handler, fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "failed", {
      timeoutMs: 15_000,
    });
    controller.abort();
    await loop.done;
    expect(await readJob(submitted.id)).toMatchObject({
      status: "failed",
      metadata: {
        imageDiscovery: "discovery-failed",
        errorDetail: "CAPTURE_FAILED",
        failureReason: "image-discovery",
      },
    });
  }, 60_000);

  it("reuses captured browser bytes while still enforcing robots policy and preserves partial results", async () => {
    const userId = await owner();
    const fs = await store();
    let fetchCalls = 0;
    const handler = createImageHandler({
      fetchAsset: async (url) => {
        fetchCalls += 1;
        return {
          body: Buffer.from("should-not-fetch"),
          status: 500,
          contentType: "text/plain",
          finalUrl: url,
        };
      },
      createPolicy: () => async (target) => {
        if (target.endsWith("/blocked.png")) {
          throw new ExtractionError("WEBSITE_ACCESS_DENIED", "Disallowed by robots.txt.");
        }
        return true;
      },
      capture: async () => ({
        finalUrl: "https://images.fixture.crawlsel.test/reused",
        title: "Reused",
        httpStatus: 200,
        resourceLoadTimedOut: false,
        html: "<html><body>Reused fixture content</body></html>",
        viewport: { width: 1440, height: 900 },
        durationMs: 10,
        stats: { requests: 2, bytes: 140, assetFailures: 0, blockedRequests: 0 },
        images: [
          {
            url: "https://images.fixture.crawlsel.test/ok.png",
            source: "img",
            alt: "OK",
            width: null,
            height: null,
          },
          {
            url: "https://images.fixture.crawlsel.test/blocked.png",
            source: "img",
            alt: "Blocked",
            width: null,
            height: null,
          },
        ],
        imageResources: new Map([
          [
            "https://images.fixture.crawlsel.test/ok.png",
            {
              body: Buffer.from(
                "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
                "hex",
              ),
              status: 200,
              contentType: "image/png",
              finalUrl: "https://images.fixture.crawlsel.test/ok.png",
            },
          ],
          [
            "https://images.fixture.crawlsel.test/blocked.png",
            {
              body: Buffer.from(
                "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082",
                "hex",
              ),
              status: 200,
              contentType: "image/png",
              finalUrl: "https://images.fixture.crawlsel.test/blocked.png",
            },
          ],
        ]),
      }),
    });
    const submitted = await submit(userId, imageBody("/reused"), handler);
    const { loop, controller } = await start(handler, fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "completed", {
      timeoutMs: 15_000,
    });
    controller.abort();
    await loop.done;
    expect(fetchCalls).toBe(0);
    expect(await readJob(submitted.id)).toMatchObject({
      status: "completed",
      metadata: {
        imageOutcome: "partial",
        discoveredImages: 2,
        savedImages: 1,
        failedResources: 1,
      },
    });
  }, 60_000);
});
