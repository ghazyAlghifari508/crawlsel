import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapes } from "~/db/schema";
import {
  createHtmlExtractionHandler,
  type HtmlExtractionDependencies,
} from "~/features/scrape/services/html/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import { readOwnedArtifact } from "~/features/scrape/services/read/artifact";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { loadScrapeHistoryPage } from "~/features/scrape/services/read/history";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import {
  captureResult,
  createHtmlWorkerFixture,
  htmlBody,
  SAMPLE_HTML,
  waitFor,
} from "~/features/scrape/tests/html-worker-fixture";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { describeScrapeModes } from "~/features/scrape/types/modes";
import { ExtractionError } from "~/lib/errors";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

const fixture = createHtmlWorkerFixture();
const { connection } = fixture;

describe("production HTML handler registration", () => {
  it("keeps Scrape HTML available with Generate DESIGN.md and Scrape Images and rejects unfinished modes", async () => {
    const registry = createProductionHandlerRegistry();
    expect(registry.has("html")).toBe(true);
    expect(registry.has("design")).toBe(true);
    expect(registry.has("images")).toBe(true);
    expect(registry.has("crawl")).toBe(false);
    const modes = describeScrapeModes(
      (["design", "html", "crawl", "images"] as const).map((mode) => ({
        mode,
        available: registry.has(mode),
      })),
    );
    expect(
      modes
        .filter((mode) => mode.available)
        .map((mode) => mode.mode)
        .sort(),
    ).toEqual(["design", "html", "images"]);

    const userId = await fixture.owner();
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: htmlBody(),
    });
    expect(submitted).toMatchObject({ mode: "html", status: "queued" });
    const design = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: { url: "https://other.example/", mode: "design" },
    });
    expect(design).toMatchObject({ mode: "design", status: "queued" });
    for (const mode of ["crawl"] as const) {
      await expect(
        submitScrapeJob({
          db: connection.db,
          registry,
          userId,
          body: { url: "https://other.example/", mode },
        }),
      ).rejects.toMatchObject({ code: "UNSUPPORTED_MODE" });
    }
  });
});

describe("HTML extraction handler behavior", () => {
  it("passes settings to capture and stores genuine HTML, preview and optional screenshot", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const observed: Array<{ waitMs?: number; includeIframes?: boolean; signal: boolean }> = [];
    const deps: HtmlExtractionDependencies = {
      capture: async (_browser, options) => {
        observed.push({
          waitMs: options.waitMs,
          includeIframes: options.includeIframes,
          signal: options.signal !== undefined,
        });
        return captureResult(options.url, {
          screenshot: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
        });
      },
    };
    const handler = createHtmlExtractionHandler(deps);
    const job = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody("https://sample.example/page", { waitMs: 1200, includeIframes: true }),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(job.id)).status === "completed");
    controller.abort();
    await loop.done;

    expect(observed).toEqual([{ waitMs: 1200, includeIframes: true, signal: true }]);
    const row = await fixture.readJob(job.id);
    expect(row).toMatchObject({
      status: "completed",
      title: "Captured Title",
      jobToken: null,
      leaseExpiresAt: null,
    });
    const metadata = row.metadata;
    expect(metadata).toMatchObject({
      stage: "completed",
      progress: 100,
      mode: "html",
      finalUrl: "https://sample.example/page",
      httpStatus: 200,
      responseReceived: true,
    });
    expect(metadata.htmlBytes).toBeGreaterThan(Buffer.byteLength(SAMPLE_HTML));
    expect(metadata.htmlArtifactId).toBeTypeOf("string");
    expect(metadata.previewHtmlArtifactId).toBeTypeOf("string");
    expect(metadata.screenshotArtifactId).toBeTypeOf("string");
    expect(metadata.previewHtmlBytes).toBeGreaterThan(0);

    const detail = await readScrapeDetail(connection.db, { scrapeId: job.id, userId });
    expect(detail.artifacts.map((artifact) => artifact.kind).sort()).toEqual([
      "html",
      "preview_html",
      "screenshot",
    ]);
    const htmlDownload = await readOwnedArtifact(connection.db, fs, {
      artifactId: metadata.htmlArtifactId ?? "",
      scrapeId: job.id,
      userId,
    });
    const htmlText = new TextDecoder().decode(htmlDownload.body);
    expect(htmlText).toContain("Sample Heading");
    expect(htmlText).toContain("<script>window.tracked=1;</script>");
    expect(htmlText).toContain('<base href="https://sample.example/page">');
    expect(htmlDownload.filename).toMatch(/\.html$/);
    expect(htmlDownload.contentType).toBe("text/html");
    expect(metadata.htmlBytes).toBe(htmlDownload.body.byteLength);

    const previewDownload = await readOwnedArtifact(connection.db, fs, {
      artifactId: metadata.previewHtmlArtifactId ?? "",
      scrapeId: job.id,
      userId,
    });
    const previewText = new TextDecoder().decode(previewDownload.body);
    expect(previewText).toContain("Sample Heading");
    expect(previewText).not.toContain("window.tracked");
    expect(previewText).toContain("Content-Security-Policy");
    expect(previewText).not.toBe(htmlText);

    const screenshotDownload = await readOwnedArtifact(connection.db, fs, {
      artifactId: metadata.screenshotArtifactId ?? "",
      scrapeId: job.id,
      userId,
    });
    expect(screenshotDownload.contentType).toBe("image/jpeg");
    expect(screenshotDownload.filename).toMatch(/-screenshot\.jpg$/);
    expect(screenshotDownload.body[0]).toBe(0xff);

    const history = await loadScrapeHistoryPage(
      connection.db,
      userId,
      parseScrapeHistorySearch({ pageSize: 10 }),
    );
    expect(history.items.items).toEqual([
      expect.objectContaining({
        id: job.id,
        mode: "html",
        status: "completed",
        title: "Captured Title",
      }),
    ]);
    const rowsBefore = await connection.db.select().from(scrapes).where(eq(scrapes.userId, userId));
    await readScrapeDetail(connection.db, { scrapeId: job.id, userId });
    expect(
      await connection.db.select().from(scrapes).where(eq(scrapes.userId, userId)),
    ).toHaveLength(rowsBefore.length);
  }, 60_000);

  it("completes without optional artifacts when preview preparation fails", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const handler = createHtmlExtractionHandler({
      capture: async (_browser, options) => captureResult(options.url),
      preparePreview: () => {
        throw new Error("preview preparation exploded");
      },
    });
    const job = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody(),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(job.id)).status === "completed");
    controller.abort();
    await loop.done;

    const row = await fixture.readJob(job.id);
    expect(row.status).toBe("completed");
    expect(row.metadata).toMatchObject({ mode: "html", stage: "completed", progress: 100 });
    expect(row.metadata.htmlArtifactId).toBeTypeOf("string");
    expect(row.metadata.previewHtmlArtifactId).toBeUndefined();
    expect(row.metadata.screenshotArtifactId).toBeUndefined();
    const detail = await readScrapeDetail(connection.db, { scrapeId: job.id, userId });
    expect(detail.artifacts.map((artifact) => artifact.kind)).toEqual(["html"]);
  }, 60_000);

  it("keeps source HTML and preview when the optional screenshot store fails", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const failingScreenshotStore: ArtifactStore = {
      name: "fs",
      put: async (input) => {
        if (input.key.includes("/screenshot/")) throw new Error("disk full");
        await fs.put(input);
      },
      get: (key) => fs.get(key),
      delete: (key) => fs.delete(key),
      list: (prefix, limit) => fs.list(prefix, limit),
    };
    const handler = createHtmlExtractionHandler({
      capture: async (_browser, options) =>
        captureResult(options.url, { screenshot: Buffer.from([0xff, 0xd8, 0xff, 1]) }),
    });
    const job = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody(),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: failingScreenshotStore,
    });
    await waitFor(async () => (await fixture.readJob(job.id)).status === "completed");
    controller.abort();
    await loop.done;

    const row = await fixture.readJob(job.id);
    expect(row.metadata.htmlArtifactId).toBeTypeOf("string");
    expect(row.metadata.previewHtmlArtifactId).toBeTypeOf("string");
    expect(row.metadata.screenshotArtifactId).toBeUndefined();
    const detail = await readScrapeDetail(connection.db, { scrapeId: job.id, userId });
    expect(detail.artifacts.map((artifact) => artifact.kind).sort()).toEqual([
      "html",
      "preview_html",
    ]);
  }, 60_000);

  it("requeues a failed HTML job through retry and completes on the next run", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    let attempt = 0;
    const handler = createHtmlExtractionHandler({
      capture: async (_browser, options) => {
        attempt += 1;
        if (attempt === 1) {
          throw new ExtractionError("WEBSITE_NAVIGATION_TIMEOUT");
        }
        return captureResult(options.url);
      },
    });
    const job = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody(),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(job.id)).status === "failed");
    const failed = await fixture.readJob(job.id);
    expect(failed.metadata).toMatchObject({
      errorDetail: "WEBSITE_NAVIGATION_TIMEOUT",
      errorSource: "website",
      failureReason: "navigation-timeout",
    });
    const retried = await retryScrapeJob(connection.db, { scrapeId: job.id, userId });
    expect(retried.status).toBe("queued");
    await waitFor(async () => (await fixture.readJob(job.id)).status === "completed");
    controller.abort();
    await loop.done;
    const row = await fixture.readJob(job.id);
    expect(row.metadata).toMatchObject({ stage: "completed", progress: 100 });
    expect(row.metadata.htmlArtifactId).toBeTypeOf("string");
    const detail = await readScrapeDetail(connection.db, { scrapeId: job.id, userId });
    expect(detail.artifacts.length).toBeGreaterThanOrEqual(1);
  }, 60_000);
});
