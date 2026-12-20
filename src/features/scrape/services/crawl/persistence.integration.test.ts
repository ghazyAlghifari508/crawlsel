import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapePages } from "~/db/schema";
import { claimScrapeJob } from "~/features/scrape/services/jobs/claim";
import { createScrapeJob } from "~/features/scrape/services/jobs/create";
import { crawlBody, crawlWorkerFixture } from "~/features/scrape/tests/crawl-worker-fixture";
import {
  insertDiscoveredCrawlPage,
  loadCrawlPageCounts,
  loadCrawlPages,
  summarizeCrawlStatuses,
  upsertCrawlPage,
} from "./persistence";

const { connection, owner } = crawlWorkerFixture;

describe("crawl persistence and fencing", () => {
  it("deduplicates discovered pages and rejects writes after the lease is lost", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, {
      userId,
      request: crawlBody("/basic/"),
    });
    const claim = await claimScrapeJob(connection.db);
    expect(claim?.id).toBe(job.id);
    if (!claim) throw new Error("Expected claim");

    const entry = {
      url: "https://crawl.fixture.crawlsel.test/basic/",
      parentUrl: null,
      depth: 0,
    };
    await insertDiscoveredCrawlPage(connection.db, claim, entry);
    await insertDiscoveredCrawlPage(connection.db, claim, entry);
    let rows = await loadCrawlPages(connection.db, { userId, scrapeId: job.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ url: entry.url, status: "queued", depth: 0 });

    await upsertCrawlPage(connection.db, claim, {
      url: entry.url,
      parentUrl: null,
      depth: 0,
      status: "completed",
      title: "Persisted",
      httpStatus: 200,
      content: {
        description: "Stored description",
        headings: ["Stored"],
        text: "Stored body",
        links: [],
        images: [],
        patterns: ["nav"],
        outgoingPages: [],
      },
      error: null,
      failureCode: null,
    });
    rows = await loadCrawlPages(connection.db, { userId, scrapeId: job.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "completed", title: "Persisted" });
    expect(await loadCrawlPageCounts(connection.db, { userId, scrapeId: job.id })).toEqual({
      discovered: 1,
      visited: 1,
      completed: 1,
      skipped: 0,
      failed: 0,
      queued: 0,
    });

    const stale = { ...claim, token: "stale-worker-token" };
    await expect(
      insertDiscoveredCrawlPage(connection.db, stale, {
        url: "https://crawl.fixture.crawlsel.test/basic/next",
        parentUrl: entry.url,
        depth: 1,
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED", failureReason: "lease-lost" });
    await expect(
      upsertCrawlPage(connection.db, stale, {
        url: entry.url,
        parentUrl: null,
        depth: 0,
        status: "failed",
        title: null,
        httpStatus: 500,
        content: null,
        error: "stale",
        failureCode: "WEBSITE_SERVER_ERROR",
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED", failureReason: "lease-lost" });
    const after = await connection.db
      .select()
      .from(scrapePages)
      .where(eq(scrapePages.scrapeId, job.id));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ status: "completed", title: "Persisted" });
  });

  it("summarizes real statuses into accurate counters", () => {
    expect(summarizeCrawlStatuses(["completed", "failed", "skipped", "queued", "queued"])).toEqual({
      discovered: 5,
      visited: 3,
      completed: 1,
      skipped: 1,
      failed: 1,
      queued: 2,
    });
  });
});
