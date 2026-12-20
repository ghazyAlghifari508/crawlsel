import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapePages } from "~/db/schema";
import { readCrawlPage } from "~/features/scrape/services/read/crawl";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  CRAWL_DELAY_HOST,
  CRAWL_FIXTURE_HOST,
  CRAWL_FIXTURE_SUBDOMAIN,
  CRAWL_ROBOTS_FAIL_HOST,
  crawlBody,
  crawlWorkerFixture,
  createCrawlHandler,
} from "~/features/scrape/tests/crawl-worker-fixture";

const { connection, owner, store, readJob, waitFor, requests } = crawlWorkerFixture;

async function pagesFor(scrapeId: string) {
  return connection.db
    .select()
    .from(scrapePages)
    .where(eq(scrapePages.scrapeId, scrapeId))
    .orderBy(asc(scrapePages.depth), asc(scrapePages.url));
}

describe("crawl scope, robots, redirects and page settings", () => {
  it("restricts scope to the seed host and follows subdomains only when enabled", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);

    const scoped = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/scope/", { maxPages: 10, maxDepth: 2 }),
    );
    await waitFor(async () => (await readJob(scoped.id)).status === "completed");
    const scopedPages = await pagesFor(scoped.id);
    expect(scopedPages.map((page) => page.url)).toEqual([
      `https://${CRAWL_FIXTURE_HOST}/scope/`,
      `https://${CRAWL_FIXTURE_HOST}/scope/a`,
    ]);
    expect(requests().some((url) => url.includes("other.example"))).toBe(false);
    expect(requests().some((url) => url.includes(CRAWL_FIXTURE_SUBDOMAIN))).toBe(false);

    const expanded = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/scope/", { maxPages: 10, maxDepth: 2, followSubdomains: true }),
    );
    await waitFor(async () => (await readJob(expanded.id)).status === "completed");
    controller.abort();
    await loop.done;
    const expandedPages = await pagesFor(expanded.id);
    expect(expandedPages.map((page) => page.url)).toContain(
      `https://${CRAWL_FIXTURE_SUBDOMAIN}/scope-child`,
    );
    expect(expandedPages.find((page) => page.url.includes(CRAWL_FIXTURE_SUBDOMAIN))?.status).toBe(
      "completed",
    );
  }, 60_000);

  it("honors robots disallow rules while allowing explicit allow overrides", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);
    const submitted = await crawlWorkerFixture.submit(userId, crawlBody("/robots/"));
    await waitFor(async () => (await readJob(submitted.id)).status === "completed");
    controller.abort();
    await loop.done;

    const pages = await pagesFor(submitted.id);
    const blocked = pages.find((page) => page.url.endsWith("/private/blocked"));
    const allowed = pages.find((page) => page.url.endsWith("/private/public/ok"));
    expect(blocked).toMatchObject({
      status: "skipped",
      failureCode: "WEBSITE_ACCESS_DENIED",
      httpStatus: null,
    });
    expect(allowed?.status).toBe("completed");
    expect(requests().some((url) => url.endsWith("/private/blocked"))).toBe(false);
    expect(requests().some((url) => url.endsWith("/private/public/ok"))).toBe(true);
    expect((await readJob(submitted.id)).metadata).toMatchObject({
      completedPages: 2,
      skippedPages: 1,
      failedResources: 0,
    });
  }, 60_000);

  it("revalidates redirects and blocks destinations outside the crawl scope", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);
    const submitted = await crawlWorkerFixture.submit(userId, crawlBody("/redirect/"));
    await waitFor(async () => (await readJob(submitted.id)).status === "completed");
    controller.abort();
    await loop.done;

    const pages = await pagesFor(submitted.id);
    const redirected = pages.find((page) => page.url.endsWith("/redirect/in"));
    expect(redirected).toMatchObject({ status: "completed", title: "Redirect Target" });
    const blocked = pages.find((page) => page.url.endsWith("/redirect/out"));
    expect(blocked).toMatchObject({ status: "failed", failureCode: "WEBSITE_BLOCKED" });
    expect(requests().some((url) => url.endsWith("/redirect/target"))).toBe(true);
    expect(requests().some((url) => url.includes("outside.example"))).toBe(false);
  }, 60_000);

  it("respects mainContentOnly, includeLinks, and includeImages settings", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);

    const included = await crawlWorkerFixture.submit(userId, crawlBody("/flags/"));
    await waitFor(async () => (await readJob(included.id)).status === "completed");
    const includedDetail = await readScrapeDetail(connection.db, {
      scrapeId: included.id,
      userId,
    });
    const includedRoot = includedDetail.pages.find((page) => page.url.endsWith("/flags/"));
    if (!includedRoot) throw new Error("Expected flags root");
    const includedContent = (
      await readCrawlPage(connection.db, {
        scrapeId: included.id,
        userId,
        pageId: includedRoot.id,
      })
    ).content;
    expect(includedContent?.text).toContain("Main body text");
    expect(includedContent?.text).not.toContain("Navigation text");
    expect(includedContent?.links).toContain(`https://${CRAWL_FIXTURE_HOST}/flags/child`);
    expect(includedContent?.images).toEqual([`https://${CRAWL_FIXTURE_HOST}/flags/image.png`]);

    const excluded = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/flags/", {
        mainContentOnly: false,
        includeLinks: false,
        includeImages: false,
      }),
    );
    await waitFor(async () => (await readJob(excluded.id)).status === "completed");
    controller.abort();
    await loop.done;
    const excludedDetail = await readScrapeDetail(connection.db, {
      scrapeId: excluded.id,
      userId,
    });
    expect(excludedDetail.pages).toHaveLength(2);
    const excludedRoot = excludedDetail.pages.find((page) => page.url.endsWith("/flags/"));
    if (!excludedRoot) throw new Error("Expected excluded flags root");
    const excludedContent = (
      await readCrawlPage(connection.db, {
        scrapeId: excluded.id,
        userId,
        pageId: excludedRoot.id,
      })
    ).content;
    expect(excludedContent?.text).toContain("Navigation text");
    expect(excludedContent?.links).toEqual([]);
    expect(excludedContent?.internalLinks).toEqual([]);
    expect(excludedContent?.externalLinks).toEqual([]);
    expect(excludedContent?.images).toEqual([]);
    expect(excludedContent?.outgoingPages).toEqual([`https://${CRAWL_FIXTURE_HOST}/flags/child`]);
  }, 60_000);

  it("enforces the one-second pacing floor and robots crawl-delay", async () => {
    const userId = await owner();
    const fs = await store();

    const delayWaits: number[] = [];
    const delayHandler = createCrawlHandler({
      wait: async (ms) => {
        delayWaits.push(ms);
      },
    });
    const first = await crawlWorkerFixture.start(delayHandler, fs);
    const delayed = await crawlWorkerFixture.submit(userId, crawlBody("/", {}, CRAWL_DELAY_HOST));
    await waitFor(async () => (await readJob(delayed.id)).status === "completed");
    first.controller.abort();
    await first.loop.done;
    expect(delayWaits).toEqual([2_000, 2_000]);
    expect(requests()).toEqual([
      `https://${CRAWL_DELAY_HOST}/`,
      `https://${CRAWL_DELAY_HOST}/next`,
    ]);

    const floorWaits: number[] = [];
    const floorHandler = createCrawlHandler({
      wait: async (ms) => {
        floorWaits.push(ms);
      },
    });
    const second = await crawlWorkerFixture.start(floorHandler, fs);
    const paced = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/basic/", { maxPages: 2, maxDepth: 1 }),
    );
    await waitFor(async () => (await readJob(paced.id)).status === "completed");
    second.controller.abort();
    await second.loop.done;
    expect(floorWaits).toEqual([1_000, 1_000]);
  }, 60_000);

  it("fails closed when robots.txt cannot be verified", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);
    const submitted = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/", {}, CRAWL_ROBOTS_FAIL_HOST),
    );
    await waitFor(async () => (await readJob(submitted.id)).status === "failed");
    controller.abort();
    await loop.done;
    const row = await readJob(submitted.id);
    expect(row.metadata).toMatchObject({
      errorDetail: "WEBSITE_SERVER_ERROR",
      httpStatus: 500,
      failedResources: 1,
    });
    const pages = await pagesFor(submitted.id);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({
      status: "failed",
      failureCode: "WEBSITE_SERVER_ERROR",
      httpStatus: 500,
    });
    expect(requests()).toEqual([]);
  }, 60_000);
});
