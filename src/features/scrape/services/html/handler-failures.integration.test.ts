import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts } from "~/db/schema";
import { createHtmlExtractionHandler } from "~/features/scrape/services/html/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import {
  captureResult,
  createHtmlWorkerFixture,
  htmlBody,
  waitFor,
} from "~/features/scrape/tests/html-worker-fixture";
import { ExtractionError } from "~/lib/errors";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

const fixture = createHtmlWorkerFixture();
const { connection } = fixture;

describe("HTML handler failure classification", () => {
  it("preserves typed website, capture and size failures with clean artifact state", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const cases = [
      { path: "/timeout", code: "WEBSITE_NAVIGATION_TIMEOUT" },
      { path: "/blocked", code: "WEBSITE_BLOCKED" },
      { path: "/denied", code: "WEBSITE_ACCESS_DENIED" },
      { path: "/capture", code: "CAPTURE_FAILED" },
      { path: "/empty", code: "NO_ANALYZABLE_CONTENT" },
      { path: "/too-large", code: "ARTIFACT_TOO_LARGE" },
    ] as const;
    const handler = createHtmlExtractionHandler({
      capture: async (_browser, options) => {
        const pathname = new URL(options.url).pathname;
        if (pathname === "/too-large") {
          return captureResult(options.url, {
            html: `<html><body><p>${"x".repeat(10_000_001)}</p></body></html>`,
          });
        }
        const found = cases.find((entry) => entry.path === pathname);
        if (found) throw new ExtractionError(found.code);
        return captureResult(options.url);
      },
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
    });

    for (const entry of cases) {
      const job = await submitScrapeJob({
        db: connection.db,
        registry: createHandlerRegistry({ html: handler }),
        userId,
        body: htmlBody(`https://sample.example${entry.path}`),
      });
      await waitFor(async () => (await fixture.readJob(job.id)).status === "failed");
      const row = await fixture.readJob(job.id);
      expect(row.metadata).toMatchObject({
        errorDetail: entry.code,
        stage: "failed",
        progress: 0,
        mode: "html",
      });
      expect(row.metadata.errorSource).toBeTypeOf("string");
      expect(row.metadata.failureReason).toBeTypeOf("string");
      expect(row.jobToken).toBeNull();
      expect(row.metadata.htmlArtifactId).toBeUndefined();
    }
    controller.abort();
    await loop.done;
  }, 60_000);

  it("fails browser acquisition as a capture failure and aborts cleanly on timeout", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    let observedAbort = false;
    const handler = createHtmlExtractionHandler({
      capture: async (_browser, options) => {
        await new Promise<void>((resolve) => {
          options.signal?.addEventListener(
            "abort",
            () => {
              observedAbort = true;
              resolve();
            },
            { once: true },
          );
        });
        throw new ExtractionError("JOB_TIMEOUT");
      },
    });
    const noBrowser = createHtmlExtractionHandler({
      capture: async () => captureResult("https://sample.example/"),
    });
    const job = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody("https://sample.example/slow"),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: fs,
      jobTimeoutMs: 60_000,
    });
    await waitFor(async () => (await fixture.readJob(job.id)).status === "capturing");
    controller.abort();
    await loop.done;
    expect(observedAbort).toBe(true);
    expect((await fixture.readJob(job.id)).status).not.toBe("completed");

    const browserFailureJob = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: noBrowser }),
      userId,
      body: htmlBody("https://sample.example/second"),
    });
    const second = await fixture.startLoop({
      handlers: { html: noBrowser },
      store: fs,
      acquireBrowser: async () => {
        throw new ExtractionError("CAPTURE_FAILED", "Browser failed to start.", {
          failureReason: "browser-init",
        });
      },
    });
    await waitFor(async () => (await fixture.readJob(browserFailureJob.id)).status === "failed");
    second.controller.abort();
    await second.loop.done;
    const failedBrowser = await fixture.readJob(browserFailureJob.id);
    expect(failedBrowser.metadata).toMatchObject({
      errorDetail: "CAPTURE_FAILED",
      errorSource: "capture",
      failureReason: "content-capture",
    });
  }, 60_000);

  it("fails the job honestly when the required HTML artifact cannot be persisted", async () => {
    const userId = await fixture.owner();
    const failingStore: ArtifactStore = {
      name: "fs",
      put: async () => {
        throw new Error("disk full");
      },
      get: async () => null,
      delete: async () => undefined,
      list: async () => [],
    };
    const handler = createHtmlExtractionHandler({
      capture: async (_browser, options) => captureResult(options.url),
    });
    const job = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ html: handler }),
      userId,
      body: htmlBody("https://sample.example/storage-failure"),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { html: handler },
      store: failingStore,
    });
    await waitFor(async () => (await fixture.readJob(job.id)).status === "failed");
    controller.abort();
    await loop.done;
    const row = await fixture.readJob(job.id);
    expect(row.metadata).toMatchObject({
      errorDetail: "STORAGE_FAILED",
      errorSource: "storage",
      failureReason: "storage-failed",
    });
    expect(row.metadata.htmlArtifactId).toBeUndefined();
    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, job.id));
    expect(artifacts.every((artifact) => artifact.status !== "active")).toBe(true);
  }, 60_000);
});
