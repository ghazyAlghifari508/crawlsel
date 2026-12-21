import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import {
  billingPeriods,
  type InsertPaymentOrderRow,
  paymentOrders,
  scrapes,
  users,
} from "~/db/schema";
import { getPaidPlanDefinition, type PaidPlanId } from "~/features/billing/catalog";
import type { PurchaseKind } from "~/features/billing/types";
import { reserveScrapeCreditsInTx, settleScrapeCreditsInTx } from "./ledger";
import {
  availableCreditsOf,
  ensureUserBillingInitialized,
  reconcileUserBillingPeriodsInTx,
} from "./periods";
import {
  activatePaidOrderPeriodInTx,
  readBillingAccountSummary,
  resolvePlanEligibility,
  SubscriptionConflictError,
} from "./subscriptions";

const createdUserIds: string[] = [];

async function seedUser(prefix: string) {
  const conn = createDatabase(getTestDatabaseUrl());
  const id = randomUUID();
  createdUserIds.push(id);
  const [user] = await conn.db
    .insert(users)
    .values({
      id,
      name: "Subscription Test",
      email: `${prefix}-${id.slice(0, 8)}@example.test`,
      emailVerified: true,
    })
    .returning();
  await conn.pool.end();
  if (!user) throw new Error("Failed to seed user");
  return user;
}

async function seedPaidOrder(userId: string, targetPlan: PaidPlanId, purchaseKind: PurchaseKind) {
  const conn = createDatabase(getTestDatabaseUrl());
  const def = getPaidPlanDefinition(targetPlan);
  const [order] = await conn.db
    .insert(paymentOrders)
    .values({
      orderId: `CSL-${randomUUID().slice(0, 12)}`,
      userId,
      targetPlan,
      purchaseKind,
      amountIdr: def.monthlyPriceIdr,
      currency: "IDR",
      creditsSnapshot: def.monthlyCredits,
      concurrentJobsSnapshot: def.entitlements.concurrentJobs,
      maxPagesSnapshot: def.entitlements.maxPagesPerCrawl,
      status: "paid",
    } satisfies InsertPaymentOrderRow)
    .returning();
  await conn.pool.end();
  if (!order) throw new Error("Failed to insert payment order");
  return order;
}

afterEach(async () => {
  if (createdUserIds.length === 0) return;
  const conn = createDatabase(getTestDatabaseUrl());
  try {
    while (createdUserIds.length > 0) {
      const id = createdUserIds.pop();
      if (id) await conn.db.delete(users).where(eq(users.id, id));
    }
  } finally {
    await conn.pool.end();
  }
});

afterAll(async () => {
  await closeDb();
});

describe("monthly subscription lifecycle and plan eligibility", () => {
  it("resolves eligibility rules cleanly without stacking or conflicting changes", () => {
    expect(
      resolvePlanEligibility({ activePlan: "free", scheduledPlan: null, pendingOrder: null }),
    ).toMatchObject({
      pro: { allowed: true, purchaseKind: "activation", startsImmediately: true },
      max: { allowed: true, purchaseKind: "activation", startsImmediately: true },
    });

    expect(
      resolvePlanEligibility({ activePlan: "pro", scheduledPlan: null, pendingOrder: null }),
    ).toMatchObject({
      pro: { allowed: true, purchaseKind: "renewal", startsImmediately: false },
      max: { allowed: true, purchaseKind: "upgrade", startsImmediately: true },
    });

    expect(
      resolvePlanEligibility({ activePlan: "max", scheduledPlan: null, pendingOrder: null }),
    ).toMatchObject({
      pro: { allowed: true, purchaseKind: "scheduled_downgrade", startsImmediately: false },
      max: { allowed: true, purchaseKind: "renewal", startsImmediately: false },
    });

    expect(
      resolvePlanEligibility({ activePlan: "max", scheduledPlan: "pro", pendingOrder: null }),
    ).toMatchObject({
      pro: { allowed: false, reasonCode: "already_scheduled" },
      max: { allowed: false, reasonCode: "conflicting_scheduled_period" },
    });
  });

  it("activates Pro from Free, preserves in-flight reservations on immediate Max upgrade, and rejects double credit stacking", async () => {
    const user = await seedUser("upgrade");
    const conn = createDatabase(getTestDatabaseUrl());
    try {
      const t0 = new Date("2026-01-10T09:00:00.000Z");
      await ensureUserBillingInitialized(conn.db, user.id, t0);

      // Activate Pro from Free immediately
      const proOrder = await seedPaidOrder(user.id, "pro", "activation");
      const proPeriod = await conn.db.transaction((tx) =>
        activatePaidOrderPeriodInTx(tx, { order: proOrder, now: t0 }),
      );
      expect(proPeriod.status).toBe("active");
      expect(proPeriod.plan).toBe("pro");
      expect(proPeriod.allocatedCredits).toBe(1000);
      expect(proPeriod.periodEnd.toISOString()).toBe("2026-02-10T09:00:00.000Z");

      // Idempotent repeat call returns the exact same period without double credit grant
      const proReplay = await conn.db.transaction((tx) =>
        activatePaidOrderPeriodInTx(tx, { order: proOrder, now: t0 }),
      );
      expect(proReplay.id).toBe(proPeriod.id);

      // Reserve 5 credits under Pro before upgrading mid-period to Max
      const [inFlight] = await conn.db
        .insert(scrapes)
        .values({
          userId: user.id,
          sourceUrl: "https://example.com/in-flight",
          domain: "example.com",
          mode: "design",
          status: "queued",
        })
        .returning();
      if (!inFlight) throw new Error("Expected in-flight scrape");

      await conn.db.transaction((tx) =>
        reserveScrapeCreditsInTx(tx, {
          userId: user.id,
          period: proPeriod,
          scrapeId: inFlight.id,
          mode: "design",
          requiredCredits: 5,
          idempotencyKey: `flight:${inFlight.id}`,
          reason: "Reserve before upgrade",
          now: t0,
        }),
      );

      // Immediate full-price upgrade to Max 5 days later -> new Max starts right now with 3,000 credits, no old credit rollover
      const t1 = new Date("2026-01-15T12:00:00.000Z");
      const maxOrder = await seedPaidOrder(user.id, "max", "upgrade");
      const maxPeriod = await conn.db.transaction((tx) =>
        activatePaidOrderPeriodInTx(tx, { order: maxOrder, now: t1 }),
      );
      expect(maxPeriod.status).toBe("active");
      expect(maxPeriod.plan).toBe("max");
      expect(maxPeriod.allocatedCredits).toBe(3000);
      expect(availableCreditsOf(maxPeriod)).toBe(3000);
      expect(maxPeriod.periodStart.toISOString()).toBe("2026-01-15T12:00:00.000Z");
      expect(maxPeriod.periodEnd.toISOString()).toBe("2026-02-15T12:00:00.000Z");

      const [oldPro] = await conn.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.id, proPeriod.id));
      expect(oldPro?.status).toBe("superseded");
      expect(oldPro?.creditsReserved).toBe(5);

      // Completing the old job settles against old superseded Pro period without reducing Max credits
      await conn.db.transaction((tx) =>
        settleScrapeCreditsInTx(tx, {
          scrapeId: inFlight.id,
          userId: user.id,
          mode: "design",
          outcome: "completed",
          reason: "Completed after upgrade",
          now: t1,
        }),
      );
      const [maxAfterOldJob] = await conn.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.id, maxPeriod.id));
      if (!maxAfterOldJob) throw new Error("Expected max period");
      expect(maxAfterOldJob.creditsUsed).toBe(0);
      expect(availableCreditsOf(maxAfterOldJob)).toBe(3000);
    } finally {
      await conn.pool.end();
    }
  });

  it("handles month-end anchored renewals, scheduled downgrades, conflicts, and expiration-during-checkout", async () => {
    const user = await seedUser("downgrade-anchor");
    const conn = createDatabase(getTestDatabaseUrl());
    try {
      const jan31 = new Date("2024-01-31T10:00:00.000Z");
      await ensureUserBillingInitialized(conn.db, user.id, jan31);

      const maxOrder = await seedPaidOrder(user.id, "max", "activation");
      const maxJan = await conn.db.transaction((tx) =>
        activatePaidOrderPeriodInTx(tx, { order: maxOrder, now: jan31 }),
      );
      expect(maxJan.periodEnd.toISOString()).toBe("2024-02-29T10:00:00.000Z");

      // Schedule downgrade to Pro before period ends -> keeps Max active until Feb 29, preserves anchorDay 31 for March 31
      const midFeb = new Date("2024-02-15T10:00:00.000Z");
      const downgradeOrder = await seedPaidOrder(user.id, "pro", "scheduled_downgrade");
      const scheduledPro = await conn.db.transaction((tx) =>
        activatePaidOrderPeriodInTx(tx, { order: downgradeOrder, now: midFeb }),
      );
      expect(scheduledPro.status).toBe("scheduled");
      expect(scheduledPro.plan).toBe("pro");
      expect(scheduledPro.periodStart.toISOString()).toBe("2024-02-29T10:00:00.000Z");
      expect(scheduledPro.periodEnd.toISOString()).toBe("2024-03-31T10:00:00.000Z");

      // Conflicting second scheduled order rejected
      const secondDowngrade = await seedPaidOrder(user.id, "max", "renewal");
      await expect(
        conn.db.transaction((tx) =>
          activatePaidOrderPeriodInTx(tx, { order: secondDowngrade, now: midFeb }),
        ),
      ).rejects.toBeInstanceOf(SubscriptionConflictError);

      // Summary before Feb 29 still shows Max active + Pro scheduled
      const summaryBefore = await readBillingAccountSummary(conn.db, user.id, midFeb);
      expect(summaryBefore.currentPlan).toBe("max");
      expect(summaryBefore.scheduledPeriod?.plan).toBe("pro");
      expect(summaryBefore.eligibility.pro.allowed).toBe(false);

      // Promote automatically when crossing Feb 29 boundary
      const mar01 = new Date("2024-03-01T00:00:00.000Z");
      const summaryAfter = await readBillingAccountSummary(conn.db, user.id, mar01);
      expect(summaryAfter.currentPlan).toBe("pro");
      expect(summaryAfter.activePeriod.allocatedCredits).toBe(1000);
      expect(summaryAfter.scheduledPeriod).toBeNull();

      // Expiration-during-checkout: an unactivated "renewal" order paid AFTER Pro expired to Free
      // activates Pro immediately instead of getting queued next month.
      const may01 = new Date("2024-05-01T00:00:00.000Z");
      const lateRenewalOrder = await seedPaidOrder(user.id, "pro", "renewal");
      const lateActivated = await conn.db.transaction((tx) =>
        activatePaidOrderPeriodInTx(tx, { order: lateRenewalOrder, now: may01 }),
      );
      expect(lateActivated.status).toBe("active");
      expect(lateActivated.plan).toBe("pro");
      expect(lateActivated.periodStart.toISOString()).toBe("2024-05-01T00:00:00.000Z");

      const { activePeriod } = await conn.db.transaction((tx) =>
        reconcileUserBillingPeriodsInTx(tx, user.id, may01),
      );
      expect(activePeriod.id).toBe(lateActivated.id);
      const historyRows = await conn.db
        .select()
        .from(billingPeriods)
        .where(and(eq(billingPeriods.userId, user.id), eq(billingPeriods.status, "expired")));
      expect(historyRows.length).toBeGreaterThanOrEqual(2);
    } finally {
      await conn.pool.end();
    }
  });
});
