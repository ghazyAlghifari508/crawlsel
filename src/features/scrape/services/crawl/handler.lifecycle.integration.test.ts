import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts, scrapePages } from "~/db/schema";
import { readCrawlPage, readCrawlPages } from "~/features/scrape/services/read/crawl";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { loadScrapeHistoryPage } from "~/features/scrape/services/read/history";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import {
  CRAWL_FIXTURE_HOST,
  crawlBody,
  crawlWorkerFixture,
  createCrawlHandler,
} from "~/features/scrape/tests/crawl-worker-fixture";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { describeScrapeModes } from "~/features/scrape/types/modes";
import { buildWebsiteBlueprint } from "~/features/scrape/utils/crawl/blueprint";

const { connection, owner, store, readJob, waitFor, requests } = crawlWorkerFixture;

describe("Crawl Website production lifecycle", () => {
  it("registers all four modes and completes a real worker crawl with owner-scoped results", async () => {
    const registry = createProductionHandlerRegistry();
    expect([...registry.keys()].sort()).toEqual(["crawl", "design", "html", "images"]);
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
    ).toEqual(["crawl", "design", "html", "images"]);

    const userId = await owner();
    const strangerId = await owner();
    const fs = await store();
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: crawlBody("/basic/", { maxPages: 10, maxDepth: 2 }),
    });
    expect(submitted).toMatchObject({ mode: "crawl", status: "queued" });

    const { loop, controller } = await crawlWorkerFixture.start(createCrawlHandler(), fs);
    await waitFor(async () => (await readJob(submitted.id)).status === "completed", {
      timeoutMs: 30_000,
    });
    controller.abort();
    await loop.done;

    const row = await readJob(submitted.id);
    expect(row).toMatchObject({ status: "completed", jobToken: null, leaseExpiresAt: null });
    expect(row.metadata).toMatchObject({
      mode: "crawl",
      stage: "completed",
      progress: 100,
      discoveredPages: 4,
      visitedPages: 4,
      completedPages: 4,
      skippedPages: 0,
      failedResources: 0,
    });
    const fetched = requests();
    expect(fetched).toEqual(
      expect.arrayContaining([
        `https://${CRAWL_FIXTURE_HOST}/basic/`,
        `https://${CRAWL_FIXTURE_HOST}/basic/about`,
        `https://${CRAWL_FIXTURE_HOST}/basic/blog`,
        `https://${CRAWL_FIXTURE_HOST}/basic/soon`,
      ]),
    );
    expect(fetched).toHaveLength(4);
    expect(fetched.some((url) => url.endsWith("/basic/logo.png"))).toBe(false);
    expect(fetched.some((url) => url.includes("outside.example"))).toBe(false);

    const detail = await readScrapeDetail(connection.db, {
      scrapeId: submitted.id,
      userId,
    });
    expect(detail.crawlScope).toEqual({
      maxPages: 10,
      maxDepth: 2,
      followSubdomains: false,
      urlRegex: "",
    });
    expect(detail.pages).toHaveLength(4);
    expect(detail.pages.map((page) => page.title)).toEqual([
      "Crawl Fixture Home",
      "About",
      "Blog",
      "Soon",
    ]);
    expect(detail.pages.every((page) => !("content" in page))).toBe(true);
    const root = detail.pages.find((page) => page.url.endsWith("/basic/"));
    expect(root?.outgoingPages).toEqual([
      `https://${CRAWL_FIXTURE_HOST}/basic/about`,
      `https://${CRAWL_FIXTURE_HOST}/basic/blog`,
    ]);

    if (!root) throw new Error("Expected root page");
    const rootDetail = await readCrawlPage(connection.db, {
      scrapeId: submitted.id,
      userId,
      pageId: root.id,
    });
    expect(rootDetail.content).toMatchObject({
      description: "Fixture home description",
      headings: ["Home", "Overview"],
    });
    expect(rootDetail.content?.images).toEqual([`https://${CRAWL_FIXTURE_HOST}/basic/logo.png`]);
    expect(rootDetail.content?.externalLinks).toEqual(["https://outside.example/"]);

    const allPages = await readCrawlPages(connection.db, {
      scrapeId: submitted.id,
      userId,
    });
    expect(allPages).toHaveLength(4);
    const blueprint = buildWebsiteBlueprint({
      pages: allPages,
      sourceUrl: detail.sourceUrl,
      scope: detail.crawlScope ?? undefined,
      domain: detail.domain,
    });
    expect(blueprint).toContain("### Page: Crawl Fixture Home");
    expect(blueprint).toContain("- Discovered: 4");
    expect(blueprint).toContain("- Completed: 4");
    expect(blueprint).toContain("## Crawl Coverage");
    expect(blueprint).toContain(`- About: https://${CRAWL_FIXTURE_HOST}/basic/about`);
    expect(blueprint).toContain("#### Page-Specific Links");

    const artifacts = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, submitted.id));
    expect(artifacts).toHaveLength(0);

    await expect(
      readScrapeDetail(connection.db, { scrapeId: submitted.id, userId: strangerId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      readCrawlPage(connection.db, {
        scrapeId: submitted.id,
        userId: strangerId,
        pageId: root.id,
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      readCrawlPages(connection.db, { scrapeId: submitted.id, userId: strangerId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const history = await loadScrapeHistoryPage(
      connection.db,
      userId,
      parseScrapeHistorySearch({ mode: "crawl" }),
    );
    expect(history.items.items.map((item) => item.id)).toContain(submitted.id);
    const strangerHistory = await loadScrapeHistoryPage(
      connection.db,
      strangerId,
      parseScrapeHistorySearch({ mode: "crawl" }),
    );
    expect(strangerHistory.items.items).toHaveLength(0);

    await expect(
      deleteScrapeHistoryEntry(connection.db, fs, strangerId, submitted.id),
    ).resolves.toBe(false);
    await expect(deleteScrapeHistoryEntry(connection.db, fs, userId, submitted.id)).resolves.toBe(
      true,
    );
    await expect(
      readScrapeDetail(connection.db, { scrapeId: submitted.id, userId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      readCrawlPage(connection.db, { scrapeId: submitted.id, userId, pageId: root.id }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    const pageRows = await connection.db
      .select()
      .from(scrapePages)
      .where(eq(scrapePages.scrapeId, submitted.id));
    expect(pageRows.length).toBe(4);
  }, 120_000);
});
