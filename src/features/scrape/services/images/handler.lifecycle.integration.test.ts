import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts } from "~/db/schema";
import { handleArtifactRequest } from "~/features/scrape/services/read/artifact-http";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import {
  captureWithImageFixture,
  createImageHandler,
  IMAGE_PNG,
  imageBody,
  imageHttpDeps,
  imageWorkerFixture,
} from "~/features/scrape/tests/image-worker-fixture";

const { connection, owner, store, readJob, waitFor, submit, start } = imageWorkerFixture;

describe("Scrape Images worker lifecycle", () => {
  it("runs authenticated capture, stores verified images, and preserves partial failures", async () => {
    const userId = await owner();
    const strangerId = await owner();
    const fs = await store();
    const extraction = await submit(
      userId,
      imageBody("/partial", {
        measureResolution: true,
        classifyType: true,
      }),
    );
    expect(extraction).toMatchObject({ mode: "images", status: "queued" });
    const { loop, controller } = await start(createImageHandler(), fs);
    await waitFor(async () => (await readJob(extraction.id)).status === "completed", {
      timeoutMs: 60_000,
    });
    controller.abort();
    await loop.done;

    expect(await readJob(extraction.id)).toMatchObject({
      status: "completed",
      jobToken: null,
      metadata: {
        mode: "images",
        stage: "completed",
        progress: 100,
        imageDiscovery: "found",
        imageOutcome: "partial",
        discoveredImages: 6,
        processedImages: 6,
        savedImages: 1,
        failedResources: 5,
        pendingImages: 0,
      },
    });
    const detail = await readScrapeDetail(connection.db, {
      scrapeId: extraction.id,
      userId,
    });
    expect(detail.images).toHaveLength(6);
    const saved = detail.images.find((image) => image.url.endsWith("/valid.png"));
    expect(saved).toMatchObject({
      status: "completed",
      format: "png",
      width: 1,
      height: 1,
      classification: "logo",
      failureCode: null,
      httpStatus: 200,
      evidence: { sources: ["img"], alt: "Company logo" },
    });
    expect(detail.images.find((image) => image.url.endsWith("/invalid.png"))).toMatchObject({
      status: "failed",
      failureCode: "INVALID_IMAGE",
      artifactId: null,
    });
    expect(detail.images.find((image) => image.url.endsWith("/mismatch.png"))).toMatchObject({
      status: "failed",
      failureCode: "INVALID_IMAGE",
      artifactId: null,
    });
    expect(detail.images.find((image) => image.url.endsWith("/unsafe.svg"))).toMatchObject({
      status: "failed",
      failureCode: "UNSAFE_SVG",
      artifactId: null,
    });
    expect(detail.images.find((image) => image.url.endsWith("/missing.png"))).toMatchObject({
      status: "failed",
      failureCode: "WEBSITE_NOT_FOUND",
      httpStatus: 404,
    });
    expect(detail.images.find((image) => image.url.endsWith("/oversized.png"))).toMatchObject({
      status: "failed",
      failureCode: "IMAGE_TOO_LARGE",
      artifactId: null,
    });
    expect(detail.artifacts.filter((artifact) => artifact.kind === "image")).toHaveLength(1);
    await expect(
      readScrapeDetail(connection.db, { scrapeId: extraction.id, userId: strangerId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    if (!saved?.artifactId) throw new Error("Expected saved image artifact");
    const deps = imageHttpDeps(userId, fs);
    const inline = await handleArtifactRequest(
      { id: extraction.id, artifactId: saved.artifactId },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      deps,
    );
    expect(inline.status).toBe(200);
    expect(inline.headers.get("Content-Type")).toBe("image/png");
    expect(inline.headers.get("Content-Disposition")).toContain("inline;");
    expect(inline.headers.get("Content-Security-Policy")).toBe("sandbox; default-src 'none'");
    expect(new Uint8Array(await inline.arrayBuffer())).toEqual(new Uint8Array(IMAGE_PNG));
    const download = await handleArtifactRequest(
      { id: extraction.id, artifactId: saved.artifactId },
      new Request("http://localhost/api/scrape/x/artifact/y?download=1"),
      deps,
    );
    expect(download.headers.get("Content-Disposition")).toContain("attachment;");
    const foreign = await handleArtifactRequest(
      { id: extraction.id, artifactId: saved.artifactId },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      imageHttpDeps(strangerId, fs),
    );
    expect(foreign.status).toBe(404);

    const artifactRows = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, extraction.id));
    expect(await deleteScrapeHistoryEntry(connection.db, fs, userId, extraction.id)).toBe(true);
    for (const artifact of artifactRows) expect(await fs.get(artifact.storageKey)).toBeNull();
    expect(
      await handleArtifactRequest(
        { id: extraction.id, artifactId: saved.artifactId },
        new Request("http://localhost/api/scrape/x/artifact/y"),
        deps,
      ),
    ).toMatchObject({ status: 404 });
  }, 120_000);

  it("discovers rendered sources and honors disabled metadata settings", async () => {
    const userId = await owner();
    const fs = await store();
    let observedOptions: { measureResolution?: boolean } | undefined;
    const handler = createImageHandler({
      capture: async (browser, options) => {
        observedOptions = options.collectImages;
        return captureWithImageFixture(browser, options);
      },
    });
    const submitted = await submit(
      userId,
      imageBody("/page", {
        measureResolution: false,
        classifyType: false,
      }),
      handler,
    );
    const { loop, controller } = await start(handler, fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "completed");
    controller.abort();
    await loop.done;
    expect(observedOptions).toEqual({ measureResolution: false });
    const detail = await readScrapeDetail(connection.db, {
      scrapeId: submitted.id,
      userId,
    });
    expect(detail.images).toHaveLength(5);
    expect(detail.images.every((image) => image.width === null && image.height === null)).toBe(
      true,
    );
    expect(detail.images.every((image) => image.classification === null)).toBe(true);
    expect(detail.images.find((image) => image.url.endsWith("/valid.png"))?.url).not.toContain(
      "#gallery",
    );
    expect(
      detail.images.find((image) => image.url.endsWith("/lazy.png"))?.evidence.sources,
    ).toEqual(["img", "data-src"]);
    expect(detail.images.find((image) => image.url.endsWith("/icon.svg"))?.format).toBe("svg");
    expect((await readJob(submitted.id)).metadata.imageOutcome).toBe("complete");
  }, 120_000);

  it("distinguishes empty discovery from a genuine all-failed run", async () => {
    const userId = await owner();
    const fs = await store();
    const handler = createImageHandler();
    const empty = await submit(userId, imageBody("/empty"), handler);
    const { loop, controller } = await start(handler, fs);
    await waitFor(async () => (await readJob(empty.id)).status === "completed");
    expect((await readJob(empty.id)).metadata).toMatchObject({
      imageDiscovery: "none",
      imageOutcome: "empty",
      discoveredImages: 0,
      savedImages: 0,
      failedResources: 0,
    });

    const allFailed = await submit(userId, imageBody("/all-failed"), handler);
    await waitFor(async () => (await readJob(allFailed.id)).status === "failed");
    controller.abort();
    await loop.done;
    expect((await readJob(allFailed.id)).metadata).toMatchObject({
      imageOutcome: "all-failed",
      discoveredImages: 2,
      processedImages: 2,
      failedResources: 2,
      savedImages: 0,
      pendingImages: 0,
      errorDetail: "ASSET_FETCH_FAILED",
    });
    const failedDetail = await readScrapeDetail(connection.db, {
      scrapeId: allFailed.id,
      userId,
    });
    expect(failedDetail.images).toHaveLength(2);
    expect(failedDetail.images.every((image) => image.status === "failed")).toBe(true);
  }, 120_000);

  it("registers images together with the other production handlers", async () => {
    const registry = createProductionHandlerRegistry();
    expect(registry.has("images")).toBe(true);
    expect(registry.has("crawl")).toBe(true);
    expect(registry.get("crawl")).toBeTypeOf("function");
    const userId = await owner();
    const crawl = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: { url: "https://images.fixture.crawlsel.test/page", mode: "crawl" },
    });
    expect(crawl).toMatchObject({ mode: "crawl", status: "queued" });
    expect(
      imageWorkerFixture.assetRequests().every((url) => {
        const parsed = new URL(url);
        return parsed.hostname === "images.fixture.crawlsel.test";
      }),
    ).toBe(true);
  });
});
