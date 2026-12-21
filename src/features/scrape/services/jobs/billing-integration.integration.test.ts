import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { billingPeriods, creditOperations, scrapePages, scrapes } from "~/db/schema";
import { availableCreditsOf, insertBillingPeriodInTx } from "~/features/billing/services/periods";
import { retryDesignSynthesis } from "~/features/scrape/services/design/enrichment-retry";
import { saveScrapeDocument } from "~/features/scrape/services/documents";
import { claimScrapeJob } from "~/features/scrape/services/jobs/claim";
import { createScrapeJob } from "~/features/scrape/services/jobs/create";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import { createScrapeJobUpdater } from "~/features/scrape/services/jobs/update";
import { deleteScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import { createQueueTestFixture } from "~/features/scrape/tests/queue-fixture";

const { connection, owner } = createQueueTestFixture();

async function seedPaidUser(plan: "pro" | "max"): Promise<string> {
  const userId = await owner();
  const start = new Date();
  await connection.db.transaction(async (tx) => {
    await insertBillingPeriodInTx(tx, {
      userId,
      plan,
      status: "active",
      periodStart: start,
      periodEnd: new Date(start.getTime() + 30 * 86_400_000),
      anchorDay: start.getUTCDate(),
      operationIdempotencyKey: `test_${plan}:${userId}`,
      now: start,
    });
  });
  return userId;
}

describe("extraction plan entitlements and credit reservation lifecycle", () => {
  it("enforces Free, Pro, and Max concurrent limits and crawl maxPages bounds", async () => {
    const freeUser = await owner();
    await expect(
      createScrapeJob(connection.db, {
        userId: freeUser,
        request: { url: "https://example.com", mode: "crawl", settings: { maxPages: 11 } },
      }),
    ).rejects.toMatchObject({ code: "PLAN_ENTITLEMENT_EXCEEDED", limit: 10, requested: 11 });

    const proUser = await seedPaidUser("pro");
    await createScrapeJob(connection.db, {
      userId: proUser,
      request: { url: "https://example.com/1", mode: "html" },
    });
    await createScrapeJob(connection.db, {
      userId: proUser,
      request: { url: "https://example.com/2", mode: "images" },
    });
    await expect(
      createScrapeJob(connection.db, {
        userId: proUser,
        request: { url: "https://example.com/3", mode: "design" },
      }),
    ).rejects.toMatchObject({ code: "QUEUE_CAPACITY", limit: 2 });

    await expect(
      createScrapeJob(connection.db, {
        userId: proUser,
        request: { url: "https://example.com/crawl", mode: "crawl", settings: { maxPages: 31 } },
      }),
    ).rejects.toMatchObject({ code: "PLAN_ENTITLEMENT_EXCEEDED", limit: 30, requested: 31 });

    const maxUser = await seedPaidUser("max");
    for (let i = 1; i <= 4; i++) {
      await createScrapeJob(connection.db, {
        userId: maxUser,
        request: { url: `https://example.com/max-${i}`, mode: "html" },
      });
    }
    await expect(
      createScrapeJob(connection.db, {
        userId: maxUser,
        request: { url: "https://example.com/max-5", mode: "html" },
      }),
    ).rejects.toMatchObject({ code: "QUEUE_CAPACITY", limit: 4 });
  });

  it("reserves credits on create, blocks overdraft, settles on completion, and bills retry cleanly", async () => {
    const userId = await owner();
    await createScrapeJob(connection.db, {
      userId,
      request: { url: "https://example.com/crawl", mode: "crawl", settings: { maxPages: 10 } },
    });

    const [afterCreate] = await connection.db
      .select()
      .from(billingPeriods)
      .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "active")));
    if (!afterCreate) throw new Error("Expected active period");
    expect(afterCreate.creditsReserved).toBe(10);
    expect(availableCreditsOf(afterCreate)).toBe(40);

    // Exhaust credits and fail remaining request without inserting scrape row
    await connection.db
      .update(billingPeriods)
      .set({ creditsUsed: 38 })
      .where(eq(billingPeriods.id, afterCreate.id));

    const claim = await claimScrapeJob(connection.db);
    if (!claim) throw new Error("Expected claimed job");
    const [scrapeRow] = await connection.db.select().from(scrapes).where(eq(scrapes.id, claim.id));
    if (!scrapeRow) throw new Error("Expected scrape row");
    const updater = createScrapeJobUpdater(connection.db, scrapeRow, claim);
    await updater({ status: "capturing" });

    // Record 3 completed pages -> should settle 3 and release 7
    await connection.db.insert(scrapePages).values([
      {
        scrapeId: scrapeRow.id,
        userId,
        url: "https://example.com/p1",
        depth: 0,
        status: "completed",
      },
      {
        scrapeId: scrapeRow.id,
        userId,
        url: "https://example.com/p2",
        depth: 1,
        status: "completed",
      },
      {
        scrapeId: scrapeRow.id,
        userId,
        url: "https://example.com/p3",
        depth: 1,
        status: "completed",
      },
    ]);
    expect(await updater.complete()).toBe(true);

    const [afterSettle] = await connection.db
      .select()
      .from(billingPeriods)
      .where(eq(billingPeriods.id, afterCreate.id));
    if (!afterSettle) throw new Error("Expected settled period");
    expect(afterSettle.creditsReserved).toBe(0);
    expect(afterSettle.creditsUsed).toBe(41);
    expect(availableCreditsOf(afterSettle)).toBe(9);

    // Now set creditsUsed to 47 -> 3 available, trying to run DESIGN.md (cost 5) fails cleanly
    await connection.db
      .update(billingPeriods)
      .set({ creditsUsed: 47 })
      .where(eq(billingPeriods.id, afterCreate.id));
    await expect(
      createScrapeJob(connection.db, {
        userId,
        request: { url: "https://example.com/design", mode: "design" },
      }),
    ).rejects.toMatchObject({
      code: "INSUFFICIENT_CREDITS",
      requiredCredits: 5,
      availableCredits: 3,
    });

    // Failure releases credits, retry reserves fresh credits cleanly
    await connection.db
      .update(billingPeriods)
      .set({ creditsUsed: 40 })
      .where(eq(billingPeriods.id, afterCreate.id));
    const imgJob = await createScrapeJob(connection.db, {
      userId,
      request: { url: "https://example.com/img", mode: "images" },
    });
    const imgClaim = await claimScrapeJob(connection.db);
    if (!imgClaim) throw new Error("Expected image claim");
    const [imgRow] = await connection.db.select().from(scrapes).where(eq(scrapes.id, imgClaim.id));
    if (!imgRow) throw new Error("Expected image row");
    const imgUpdater = createScrapeJobUpdater(connection.db, imgRow, imgClaim);
    expect(await imgUpdater.fail("CAPTURE_FAILED", { message: "boom" })).toBe(true);

    const retried = await retryScrapeJob(connection.db, { scrapeId: imgJob.id, userId });
    expect(retried.status).toBe("queued");
    const ops = await connection.db
      .select()
      .from(creditOperations)
      .where(eq(creditOperations.scrapeId, imgJob.id));
    expect(ops).toHaveLength(2);
    expect(ops.filter((o) => o.status === "reserved")).toHaveLength(1);
    expect(ops.filter((o) => o.status === "released")).toHaveLength(1);
  });

  it("blocks stale-worker credit settlement, handles WORKER_INTERRUPTED, and cleans active deletion", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, {
      userId,
      request: { url: "https://example.com/stale", mode: "design" },
    });

    const staleClaim = await claimScrapeJob(connection.db);
    if (!staleClaim) throw new Error("Expected first claim");
    // Simulate lease expiry + new claim stealing lease
    await connection.db
      .update(scrapes)
      .set({ leaseExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(scrapes.id, job.id));
    const freshClaim = await claimScrapeJob(connection.db);
    if (!freshClaim) throw new Error("Expected reclaimed claim");

    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!row) throw new Error("Expected job row");
    const staleUpdater = createScrapeJobUpdater(connection.db, row, staleClaim);
    await expect(staleUpdater({ status: "capturing" })).rejects.toMatchObject({
      failureReason: "lease-lost",
    });
    expect(await staleUpdater.fail("CAPTURE_FAILED")).toBe(false);

    // Exhaust retry budget so claimScrapeJob marks WORKER_INTERRUPTED and releases credits
    await connection.db
      .update(scrapes)
      .set({ leaseExpiresAt: new Date(Date.now() - 60_000), jobAttempts: 3 })
      .where(eq(scrapes.id, job.id));
    expect(await claimScrapeJob(connection.db)).toBeNull();
    const [periodAfterInterrupt] = await connection.db
      .select()
      .from(billingPeriods)
      .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "active")));
    if (!periodAfterInterrupt) throw new Error("Expected period after interrupt");
    expect(periodAfterInterrupt.creditsReserved).toBe(0);
    expect(availableCreditsOf(periodAfterInterrupt)).toBe(50);

    // Deleting an active job releases credits and blocks subsequent stale worker write
    const activeJob = await createScrapeJob(connection.db, {
      userId,
      request: { url: "https://example.com/delete-me", mode: "html" },
    });
    const activeClaim = await claimScrapeJob(connection.db);
    if (!activeClaim) throw new Error("Expected active claim");
    expect(await deleteScrapeHistoryItem(connection.db, userId, activeJob.id)).toBe(true);
    const [afterDelete] = await connection.db
      .select()
      .from(billingPeriods)
      .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "active")));
    if (!afterDelete) throw new Error("Expected period after delete");
    expect(afterDelete.creditsReserved).toBe(0);
    expect(availableCreditsOf(afterDelete)).toBe(50);

    const [deletedRow] = await connection.db
      .select()
      .from(scrapes)
      .where(eq(scrapes.id, activeJob.id));
    if (!deletedRow) throw new Error("Expected deleted row");
    const lateWorker = createScrapeJobUpdater(connection.db, deletedRow, activeClaim);
    expect(await lateWorker.complete()).toBe(false);
  });

  it("preserves AI enrichment retry budget when AI configuration is missing", async () => {
    const userId = await owner();
    const originalModel = process.env.SCRAPE_AI_MODEL;
    process.env.SCRAPE_AI_MODEL = "";
    try {
      const id = randomUUID();
      await connection.db.insert(scrapes).values({
        id,
        userId,
        sourceUrl: "https://example.com/ai-check",
        domain: "example.com",
        mode: "design",
        status: "completed",
        metadata: {
          mode: "design",
          stage: "completed",
          visualEvidence: FIXTURE,
          aiEnrichment: "unavailable",
          aiEnrichmentCause: "unconfigured",
          aiEnrichmentAttempts: 0,
        },
      });
      await saveScrapeDocument(connection.db, {
        scrapeId: id,
        userId,
        designMd: "# Deterministic baseline\n",
      });

      const res1 = await retryDesignSynthesis(connection.db, { scrapeId: id, userId });
      const res2 = await retryDesignSynthesis(connection.db, { scrapeId: id, userId });
      const res3 = await retryDesignSynthesis(connection.db, { scrapeId: id, userId });

      expect(res1.status).toBe("unavailable");
      expect(res2.enrichment?.cause).toBe("unconfigured");
      expect(res3.status).toBe("unavailable");

      const [reloaded] = await connection.db.select().from(scrapes).where(eq(scrapes.id, id));
      expect(reloaded?.metadata.aiEnrichmentAttempts).toBe(0);
    } finally {
      process.env.SCRAPE_AI_MODEL = originalModel;
    }
  });
});
