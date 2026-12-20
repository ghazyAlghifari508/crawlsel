import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts, scrapePages } from "~/db/schema";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import {
  crawlBody,
  crawlFixtureFetch,
  crawlWorkerFixture,
  createCrawlHandler,
} from "~/features/scrape/tests/crawl-worker-fixture";
import { ExtractionError } from "~/lib/errors";

const { connection, owner, store, readJob, waitFor, requests, resetRequests } = crawlWorkerFixture;

async function pagesFor(scrapeId: string) {
  return connection.db
    .select()
    .from(scrapePages)
    .where(eq(scrapePages.scrapeId, scrapeId))
    .orderBy(asc(scrapePages.depth), asc(scrapePages.url));
}

function blockUntilAborted(signal?: AbortSignal): Promise<never> {
  const { promise, reject } = Promise.withResolvers<never>();
  const fail = () => reject(new ExtractionError("JOB_TIMEOUT"));
  if (signal?.aborted) {
    fail();
    return promise;
  }
  signal?.addEventListener("abort", fail, { once: true });
  return promise;
}

describe("Crawl Website recovery and cleanup", () => {
  it("recovers an interrupted crawl from the persistent frontier and reuses completed pages", async () => {
    const userId = await owner();
    const fs = await store();
    const submitted = await crawlWorkerFixture.submit(userId, crawlBody("/retry/"));
    const blockingHandler = createCrawlHandler({
      fetchAsset: async (url, redirects, options) => {
        if (url.endsWith("/retry/next")) return blockUntilAborted(options?.signal);
        return crawlFixtureFetch(url, redirects, options);
      },
    });
    const first = await crawlWorkerFixture.start(blockingHandler, fs);
    await waitFor(async () => {
      const rows = await pagesFor(submitted.id);
      return (
        rows.some((row) => row.url.endsWith("/retry/") && row.status === "completed") &&
        rows.some((row) => row.url.endsWith("/retry/next") && row.status === "queued") &&
        rows.some((row) => row.url.endsWith("/retry/third") && row.status === "queued")
      );
    });
    expect((await readJob(submitted.id)).status).toBe("capturing");
    first.controller.abort();
    await first.loop.done;

    const interrupted = await readJob(submitted.id);
    expect(interrupted.status).toBe("failed");
    expect(interrupted.metadata).toMatchObject({
      errorDetail: "JOB_TIMEOUT",
      failedAtStage: "capturing",
    });
    const interruptedPages = await pagesFor(submitted.id);
    expect(interruptedPages.map((row) => [row.url.split("/retry/")[1], row.status])).toEqual([
      ["", "completed"],
      ["next", "queued"],
      ["third", "queued"],
    ]);

    resetRequests();
    await retryScrapeJob(connection.db, { scrapeId: submitted.id, userId });
    const second = await crawlWorkerFixture.start(createCrawlHandler(), fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "completed", {
      timeoutMs: 30_000,
    });
    second.controller.abort();
    await second.loop.done;

    const recoveredRequests = requests();
    expect(recoveredRequests.some((url) => url.endsWith("/retry/"))).toBe(false);
    expect(recoveredRequests.some((url) => url.endsWith("/retry/next"))).toBe(true);
    expect(recoveredRequests.some((url) => url.endsWith("/retry/third"))).toBe(true);
    const finalPages = await pagesFor(submitted.id);
    expect(finalPages).toHaveLength(3);
    expect(finalPages.every((row) => row.status === "completed")).toBe(true);
    expect(finalPages.find((row) => row.url.endsWith("/retry/"))?.content).not.toBeNull();
    expect(await readJob(submitted.id)).toMatchObject({
      status: "completed",
      metadata: {
        discoveredPages: 3,
        visitedPages: 3,
        completedPages: 3,
        skippedPages: 0,
        failedResources: 0,
      },
    });
  }, 90_000);

  it("times out cleanly without storing artifacts or fabricated pages", async () => {
    const userId = await owner();
    const fs = await store();
    const submitted = await crawlWorkerFixture.submit(userId, crawlBody("/slow/"));
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs, 300);
    await waitFor(async () => (await readJob(submitted.id)).status === "failed", {
      timeoutMs: 15_000,
    });
    controller.abort();
    await loop.done;

    const row = await readJob(submitted.id);
    expect(row).toMatchObject({ status: "failed", jobToken: null, leaseExpiresAt: null });
    expect(row.metadata).toMatchObject({
      errorDetail: "JOB_TIMEOUT",
      failedAtStage: "capturing",
    });
    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(artifacts).toHaveLength(0);
    expect(await pagesFor(submitted.id)).toHaveLength(0);
  }, 60_000);
});
