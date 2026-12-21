import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import {
  billingPeriods,
  creditLedgerEntries,
  creditOperations,
  scrapePages,
  scrapes,
  users,
} from "~/db/schema";
import { ExtractionError } from "~/lib/errors";
import {
  reconcileDeletedScrapeCreditsInTx,
  reserveScrapeCreditsInTx,
  settleScrapeCreditsInTx,
} from "./ledger";
import { listUserCreditLedger } from "./ledger-queries";
import {
  addCalendarMonthsUtc,
  availableCreditsOf,
  ensureUserBillingInitialized,
  reconcileDueBillingPeriods,
  reconcileUserBillingPeriodsInTx,
} from "./periods";

const createdUserIds: string[] = [];

async function seedUser(emailPrefix: string) {
  const connection = createDatabase(getTestDatabaseUrl());
  const id = randomUUID();
  createdUserIds.push(id);
  const [user] = await connection.db
    .insert(users)
    .values({
      id,
      name: "Billing Period Test",
      email: `${emailPrefix}-${id.slice(0, 8)}@example.test`,
      emailVerified: true,
    })
    .returning();
  await connection.pool.end();
  if (!user) throw new Error("Failed to seed test user");
  return user;
}

afterEach(async () => {
  if (createdUserIds.length === 0) return;
  const connection = createDatabase(getTestDatabaseUrl());
  try {
    while (createdUserIds.length > 0) {
      const id = createdUserIds.pop();
      if (id) {
        await connection.db.delete(users).where(eq(users.id, id));
      }
    }
  } finally {
    await connection.pool.end();
  }
});

afterAll(async () => {
  await closeDb();
});

describe("billing periods, allocations, and credit ledger invariants", () => {
  it("clamps UTC calendar-month anniversaries cleanly for month-ends and leap years", () => {
    const nonLeapJan31 = new Date("2025-01-31T14:30:45.123Z");
    expect(addCalendarMonthsUtc(nonLeapJan31, 1).toISOString()).toBe("2025-02-28T14:30:45.123Z");
    expect(addCalendarMonthsUtc(nonLeapJan31, 2, 31).toISOString()).toBe(
      "2025-03-31T14:30:45.123Z",
    );

    const leapJan31 = new Date("2024-01-31T00:00:00.000Z");
    expect(addCalendarMonthsUtc(leapJan31, 1).toISOString()).toBe("2024-02-29T00:00:00.000Z");
    expect(addCalendarMonthsUtc(new Date("2024-02-29T00:00:00.000Z"), 1, 31).toISOString()).toBe(
      "2024-03-31T00:00:00.000Z",
    );
  });

  it("initializes Free plan once under concurrent callers and enforces ledger conservation", async () => {
    const user = await seedUser("init");
    const connection = createDatabase(getTestDatabaseUrl());
    try {
      const now = new Date("2026-01-15T10:00:00.000Z");
      const results = await Promise.all([
        ensureUserBillingInitialized(connection.db, user.id, now),
        ensureUserBillingInitialized(connection.db, user.id, now),
        ensureUserBillingInitialized(connection.db, user.id, now),
      ]);

      expect(results[0]?.id).toBeTruthy();
      expect(results[1]?.id).toBe(results[0]?.id);
      expect(results[2]?.id).toBe(results[0]?.id);

      const periods = await connection.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, user.id));
      expect(periods).toHaveLength(1);
      expect(periods[0]?.plan).toBe("free");
      expect(periods[0]?.allocatedCredits).toBe(50);
      expect(periods[0]?.periodEnd.toISOString()).toBe("2026-02-15T10:00:00.000Z");

      const ledger = await listUserCreditLedger(connection.db, user.id);
      expect(ledger.total).toBe(1);
      expect(ledger.items[0]).toMatchObject({
        entryType: "allocation",
        availableDelta: 50,
        reservedDelta: 0,
        consumedDelta: 0,
      });
    } finally {
      await connection.pool.end();
    }
  });

  it("prevents concurrent overdraft during credit reservation", async () => {
    const user = await seedUser("concurrent-reserve");
    const connection = createDatabase(getTestDatabaseUrl());
    try {
      const period = await ensureUserBillingInitialized(
        connection.db,
        user.id,
        new Date("2026-03-01T00:00:00.000Z"),
      );
      if (!period) throw new Error("Expected initial period");

      const [scrapeA, scrapeB] = await connection.db
        .insert(scrapes)
        .values([
          {
            userId: user.id,
            sourceUrl: "https://example.com/a",
            domain: "example.com",
            mode: "crawl",
            status: "queued",
          },
          {
            userId: user.id,
            sourceUrl: "https://example.com/b",
            domain: "example.com",
            mode: "crawl",
            status: "queued",
          },
        ])
        .returning();
      if (!scrapeA || !scrapeB) throw new Error("Expected scrapes");

      const attempts = await Promise.allSettled([
        connection.db.transaction(async (tx) => {
          const { activePeriod } = await reconcileUserBillingPeriodsInTx(
            tx,
            user.id,
            new Date("2026-03-01T00:01:00.000Z"),
          );
          return reserveScrapeCreditsInTx(tx, {
            userId: user.id,
            period: activePeriod,
            scrapeId: scrapeA.id,
            mode: "crawl",
            requiredCredits: 30,
            idempotencyKey: `res:${scrapeA.id}`,
            reason: "Reserve A",
          });
        }),
        connection.db.transaction(async (tx) => {
          const { activePeriod } = await reconcileUserBillingPeriodsInTx(
            tx,
            user.id,
            new Date("2026-03-01T00:01:00.000Z"),
          );
          return reserveScrapeCreditsInTx(tx, {
            userId: user.id,
            period: activePeriod,
            scrapeId: scrapeB.id,
            mode: "crawl",
            requiredCredits: 30,
            idempotencyKey: `res:${scrapeB.id}`,
            reason: "Reserve B",
          });
        }),
      ]);

      const succeeded = attempts.filter((a) => a.status === "fulfilled");
      const rejected = attempts.filter((a): a is PromiseRejectedResult => a.status === "rejected");
      expect(succeeded).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      const rejection = rejected[0]?.reason;
      expect(rejection).toBeInstanceOf(ExtractionError);
      if (rejection instanceof ExtractionError) {
        expect(rejection.code).toBe("INSUFFICIENT_CREDITS");
      }

      const [reloaded] = await connection.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.id, period.id));
      if (!reloaded) throw new Error("Expected reloaded period");
      expect(reloaded.creditsReserved).toBe(30);
      expect(availableCreditsOf(reloaded)).toBe(20);
    } finally {
      await connection.pool.end();
    }
  });

  it("settles crawl pages accurately, releases unused reservation, and isolates expired periods", async () => {
    const user = await seedUser("settle-rollover");
    const connection = createDatabase(getTestDatabaseUrl());
    try {
      const start = new Date("2026-01-31T08:00:00.000Z");
      const periodA = await ensureUserBillingInitialized(connection.db, user.id, start);
      if (!periodA) throw new Error("Expected initial period");

      const [crawlScrape, inFlightDesign] = await connection.db
        .insert(scrapes)
        .values([
          {
            userId: user.id,
            sourceUrl: "https://example.com",
            domain: "example.com",
            mode: "crawl",
            status: "queued",
          },
          {
            userId: user.id,
            sourceUrl: "https://example.com/design",
            domain: "example.com",
            mode: "design",
            status: "queued",
          },
        ])
        .returning();
      if (!crawlScrape || !inFlightDesign) throw new Error("Expected seeded scrapes");

      await connection.db.transaction(async (tx) => {
        const { activePeriod } = await reconcileUserBillingPeriodsInTx(tx, user.id, start);
        await reserveScrapeCreditsInTx(tx, {
          userId: user.id,
          period: activePeriod,
          scrapeId: crawlScrape.id,
          mode: "crawl",
          requiredCredits: 10,
          idempotencyKey: `crawl:${crawlScrape.id}`,
          reason: "Reserve crawl",
          now: start,
        });
        await reserveScrapeCreditsInTx(tx, {
          userId: user.id,
          period: activePeriod,
          scrapeId: inFlightDesign.id,
          mode: "design",
          requiredCredits: 5,
          idempotencyKey: `design:${inFlightDesign.id}`,
          reason: "Reserve design",
          now: start,
        });
      });

      // Simulate 4 completed pages + 1 failed page on crawl
      await connection.db.insert(scrapePages).values([
        {
          scrapeId: crawlScrape.id,
          userId: user.id,
          url: "https://example.com/1",
          depth: 0,
          status: "completed",
        },
        {
          scrapeId: crawlScrape.id,
          userId: user.id,
          url: "https://example.com/2",
          depth: 1,
          status: "completed",
        },
        {
          scrapeId: crawlScrape.id,
          userId: user.id,
          url: "https://example.com/3",
          depth: 1,
          status: "completed",
        },
        {
          scrapeId: crawlScrape.id,
          userId: user.id,
          url: "https://example.com/4",
          depth: 1,
          status: "completed",
        },
        {
          scrapeId: crawlScrape.id,
          userId: user.id,
          url: "https://example.com/5",
          depth: 1,
          status: "failed",
        },
      ]);

      const settledCrawl = await connection.db.transaction((tx) =>
        settleScrapeCreditsInTx(tx, {
          scrapeId: crawlScrape.id,
          userId: user.id,
          mode: "crawl",
          outcome: "completed",
          reason: "Completed crawl",
        }),
      );
      expect(settledCrawl?.settledCredits).toBe(4);
      expect(settledCrawl?.measuredUnits).toBe(4);
      expect(settledCrawl?.status).toBe("settled");

      // Roll over into Feb 28 (month-end clamped) with zero unused credit carryover
      const afterBoundary = new Date("2026-03-01T00:00:00.000Z");
      const reconciled = await reconcileDueBillingPeriods(connection.db, { now: afterBoundary });
      expect(reconciled.reconciledUsers).toBe(1);

      const { activePeriod: periodB } = await connection.db.transaction((tx) =>
        reconcileUserBillingPeriodsInTx(tx, user.id, afterBoundary),
      );
      expect(periodB.id).not.toBe(periodA.id);
      expect(availableCreditsOf(periodB)).toBe(50);

      // Now fail the in-flight design job from expired period A; released credits
      // must return ONLY to period A, never leaking into active period B.
      const releasedLate = await connection.db.transaction((tx) =>
        settleScrapeCreditsInTx(tx, {
          scrapeId: inFlightDesign.id,
          userId: user.id,
          mode: "design",
          outcome: "failed",
          reason: "Worker interrupted",
          now: afterBoundary,
        }),
      );
      expect(releasedLate?.status).toBe("released");
      expect(releasedLate?.settledCredits).toBe(0);

      const [reloadedPeriodB] = await connection.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.id, periodB.id));
      if (!reloadedPeriodB) throw new Error("Expected reloaded period B");
      expect(availableCreditsOf(reloadedPeriodB)).toBe(50);

      // Deleting an active job without completed artifacts releases its reservation cleanly
      const [activeImg] = await connection.db
        .insert(scrapes)
        .values({
          userId: user.id,
          sourceUrl: "https://example.com/images",
          domain: "example.com",
          mode: "images",
          status: "queued",
        })
        .returning();
      if (!activeImg) throw new Error("Expected active image scrape");
      await connection.db.transaction((tx) =>
        reserveScrapeCreditsInTx(tx, {
          userId: user.id,
          period: periodB,
          scrapeId: activeImg.id,
          mode: "images",
          requiredCredits: 3,
          idempotencyKey: `img:${activeImg.id}`,
          reason: "Reserve image",
          now: afterBoundary,
        }),
      );
      await connection.db.transaction((tx) =>
        reconcileDeletedScrapeCreditsInTx(tx, {
          scrapeId: activeImg.id,
          userId: user.id,
          mode: "images",
          status: "queued",
          now: afterBoundary,
        }),
      );

      // Verify strict SQL ledger conservation across every billing period of user
      const allPeriods = await connection.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, user.id));
      for (const p of allPeriods) {
        const [sums] = await connection.db
          .select({
            availSum: sql<number>`COALESCE(SUM(${creditLedgerEntries.availableDelta}), 0)::int`,
            resSum: sql<number>`COALESCE(SUM(${creditLedgerEntries.reservedDelta}), 0)::int`,
            usedSum: sql<number>`COALESCE(SUM(${creditLedgerEntries.consumedDelta}), 0)::int`,
          })
          .from(creditLedgerEntries)
          .where(
            and(
              eq(creditLedgerEntries.billingPeriodId, p.id),
              eq(creditLedgerEntries.userId, user.id),
            ),
          );
        expect(sums?.availSum).toBe(availableCreditsOf(p));
        expect(sums?.resSum).toBe(p.creditsReserved);
        expect(sums?.usedSum).toBe(p.creditsUsed);
      }

      const ops = await connection.db
        .select()
        .from(creditOperations)
        .where(eq(creditOperations.userId, user.id));
      expect(ops.every((o) => o.status !== "reserved")).toBe(true);
    } finally {
      await connection.pool.end();
    }
  });
});
