import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts, scrapePages } from "~/db/schema";
import { readCrawlPage } from "~/features/scrape/services/read/crawl";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  CRAWL_FIXTURE_HOST,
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

describe("crawl limits, filtering and outcomes", () => {
  it("enforces max pages and max depth with breadth-first traversal", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);

    const capped = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/limits/", { maxPages: 2, maxDepth: 5 }),
    );
    await waitFor(async () => (await readJob(capped.id)).status === "completed");
    const cappedPages = await pagesFor(capped.id);
    expect(cappedPages.map((page) => page.url)).toEqual([
      `https://${CRAWL_FIXTURE_HOST}/limits/`,
      `https://${CRAWL_FIXTURE_HOST}/limits/a`,
    ]);
    expect((await readJob(capped.id)).metadata).toMatchObject({
      discoveredPages: 2,
      completedPages: 2,
    });

    const shallow = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/limits/", { maxPages: 10, maxDepth: 1 }),
    );
    await waitFor(async () => (await readJob(shallow.id)).status === "completed");
    const shallowPages = await pagesFor(shallow.id);
    expect(shallowPages).toHaveLength(4);
    expect(shallowPages.map((page) => page.depth)).toEqual([0, 1, 1, 1]);
    expect(requests().some((url) => url.endsWith("/limits/deep"))).toBe(false);

    const deeper = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/limits/", { maxPages: 10, maxDepth: 2 }),
    );
    await waitFor(async () => (await readJob(deeper.id)).status === "completed");
    controller.abort();
    await loop.done;
    const deeperPages = await pagesFor(deeper.id);
    expect(deeperPages).toHaveLength(5);
    expect(deeperPages.find((page) => page.url.endsWith("/limits/deep"))).toMatchObject({
      depth: 2,
      status: "completed",
    });
  }, 60_000);

  it("filters discovered URLs with urlRegex while always processing the seed", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);

    const filtered = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/regex/", { urlRegex: "/regex/keep/" }),
    );
    await waitFor(async () => (await readJob(filtered.id)).status === "completed");
    const filteredPages = await pagesFor(filtered.id);
    expect(filteredPages.map((page) => new URL(page.url).pathname)).toEqual([
      "/regex/",
      "/regex/keep/one",
      "/regex/keep/three",
    ]);
    expect(requests().some((url) => url.includes("/regex/skip/"))).toBe(false);

    const seedOnly = await crawlWorkerFixture.submit(
      userId,
      crawlBody("/regex/", { urlRegex: "/never-matches/" }),
    );
    await waitFor(async () => (await readJob(seedOnly.id)).status === "completed");
    controller.abort();
    await loop.done;
    expect(await pagesFor(seedOnly.id)).toHaveLength(1);
  }, 60_000);

  it("keeps partial results and records honest page failures", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);

    const partial = await crawlWorkerFixture.submit(userId, crawlBody("/partial/"));
    await waitFor(async () => (await readJob(partial.id)).status === "completed");
    const partialPages = await pagesFor(partial.id);
    expect(partialPages.find((page) => page.url.endsWith("/failures/missing"))).toMatchObject({
      status: "failed",
      failureCode: "WEBSITE_NOT_FOUND",
      httpStatus: 404,
    });
    expect((await readJob(partial.id)).metadata).toMatchObject({
      discoveredPages: 3,
      completedPages: 2,
      failedResources: 1,
      skippedPages: 0,
    });

    const failures = await crawlWorkerFixture.submit(userId, crawlBody("/failures/"));
    await waitFor(async () => (await readJob(failures.id)).status === "completed");
    controller.abort();
    await loop.done;
    const rows = await pagesFor(failures.id);
    expect(rows.find((row) => row.url.endsWith("/failures/missing"))).toMatchObject({
      status: "failed",
      failureCode: "WEBSITE_NOT_FOUND",
      httpStatus: 404,
    });
    expect(rows.find((row) => row.url.endsWith("/failures/not-html"))).toMatchObject({
      status: "failed",
      failureCode: "NO_ANALYZABLE_CONTENT",
    });
    expect(rows.find((row) => row.url.endsWith("/failures/oversized"))).toMatchObject({
      status: "failed",
      failureCode: "NO_ANALYZABLE_CONTENT",
    });
    const empty = rows.find((row) => row.url.endsWith("/failures/empty"));
    expect(empty).toMatchObject({ status: "completed", httpStatus: 200 });
    const detail = await readScrapeDetail(connection.db, { scrapeId: failures.id, userId });
    expect(detail.pages).toHaveLength(5);
    if (!empty) throw new Error("Expected empty page");
    const emptyDetail = await readCrawlPage(connection.db, {
      scrapeId: failures.id,
      userId,
      pageId: empty.id,
    });
    expect(emptyDetail.content).toMatchObject({
      headings: [],
      sections: [],
      text: "",
      links: [],
      images: [],
    });
    expect((await readJob(failures.id)).metadata).toMatchObject({
      discoveredPages: 5,
      completedPages: 2,
      failedResources: 3,
    });
  }, 90_000);

  it("fails the job when no page completes while preserving failure evidence", async () => {
    const userId = await owner();
    const fs = await store();
    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);
    const submitted = await crawlWorkerFixture.submit(userId, crawlBody("/all-failed/"));
    await waitFor(async () => (await readJob(submitted.id)).status === "failed");
    controller.abort();
    await loop.done;

    const row = await readJob(submitted.id);
    expect(row).toMatchObject({ status: "failed", jobToken: null, leaseExpiresAt: null });
    expect(row.metadata).toMatchObject({
      errorDetail: "WEBSITE_NOT_FOUND",
      failedAtStage: "capturing",
      httpStatus: 404,
      discoveredPages: 1,
      visitedPages: 1,
      completedPages: 0,
      failedResources: 1,
    });
    const pages = await pagesFor(submitted.id);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({
      status: "failed",
      failureCode: "WEBSITE_NOT_FOUND",
      httpStatus: 404,
    });
    if (!pages[0]) throw new Error("Expected failed page");
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(detail.pages).toHaveLength(1);
    const pageDetail = await readCrawlPage(connection.db, {
      scrapeId: submitted.id,
      userId,
      pageId: pages[0].id,
    });
    expect(pageDetail).toMatchObject({ status: "failed", content: null });
    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(artifacts).toHaveLength(0);
  }, 60_000);
});
