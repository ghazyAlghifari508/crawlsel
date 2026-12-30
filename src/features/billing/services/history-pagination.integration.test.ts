import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { billingPeriods, creditLedgerEntries, paymentOrders, users } from "~/db/schema";
import {
  readOwnedPaymentOrder,
  readPaymentHistoryPage,
} from "~/features/payments/services/history";
import { readCreditActivityPage } from "./ledger-queries";
import { ensureUserBillingInitialized } from "./periods";

const firstPage = { page: 1, pageSize: 10 };

describe("owner-scoped billing history pagination", () => {
  it("returns bounded deterministic pages, exact counts and no accounting mutations", async () => {
    const conn = createDatabase(getTestDatabaseUrl());
    const owner = randomUUID();
    const other = randomUUID();
    const timestamp = new Date("2090-01-01T00:00:00Z");
    try {
      await conn.db.insert(users).values(
        [owner, other].map((id) => ({
          id,
          name: "Pagination test",
          email: `${id}@example.test`,
        })),
      );
      expect(await readCreditActivityPage(conn.db, owner, firstPage)).toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 10,
        pageCount: 0,
      });
      expect(await readPaymentHistoryPage(conn.db, owner, firstPage)).toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 10,
        pageCount: 0,
      });
      await ensureUserBillingInitialized(conn.db, owner);
      await ensureUserBillingInitialized(conn.db, other);
      const [period] = await conn.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, owner));
      if (!period) throw new Error("Expected initialized billing period");
      const fixtures = Array.from({ length: 20 }, (_, i) => ({
        id: `${owner}-${String(i).padStart(2, "0")}`,
        operationKey: `${owner}-entry-${i}`,
        userId: owner,
        billingPeriodId: period.id,
        entryType: "admin_adjustment" as const,
        amount: 1,
        availableDelta: 1,
        reservedDelta: 0,
        consumedDelta: 0,
        reason: "Controlled history fixture",
        createdAt: timestamp,
      }));
      await conn.db.insert(creditLedgerEntries).values(fixtures.slice(0, 4));
      const few = await readCreditActivityPage(conn.db, owner, firstPage);
      expect(few.items).toHaveLength(5);
      expect(few.total).toBe(5);
      await conn.db.insert(creditLedgerEntries).values(fixtures.slice(4, 9));
      const exactly = await readCreditActivityPage(conn.db, owner, { page: 2, pageSize: 10 });
      expect(exactly.page).toBe(1);
      expect(exactly.total).toBe(10);
      expect(exactly.items).toHaveLength(10);
      await conn.db.insert(creditLedgerEntries).values(fixtures.slice(9));
      const before = await conn.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, owner));
      const first = await readCreditActivityPage(conn.db, owner, firstPage);
      const second = await readCreditActivityPage(conn.db, owner, { page: 2, pageSize: 10 });
      const last = await readCreditActivityPage(conn.db, owner, { page: 3, pageSize: 10 });
      expect(first.total).toBe(21);
      expect(first.pageCount).toBe(3);
      expect(first.items.map((row) => row.id)).toEqual(
        fixtures
          .slice(10)
          .reverse()
          .map((row) => row.id),
      );
      expect(second.items.map((row) => row.id)).toEqual(
        fixtures
          .slice(0, 10)
          .reverse()
          .map((row) => row.id),
      );
      expect(last.items).toHaveLength(1);
      expect(last.items[0]?.entryType).toBe("allocation");
      expect((await readCreditActivityPage(conn.db, other, firstPage)).total).toBe(1);
      await expect(
        readCreditActivityPage(conn.db, owner, { page: 0, pageSize: 10 }),
      ).rejects.toThrow();
      await expect(
        readCreditActivityPage(conn.db, owner, { page: 1, pageSize: 51 }),
      ).rejects.toThrow();
      await expect(
        readCreditActivityPage(conn.db, owner, { page: 1.5, pageSize: 10 }),
      ).rejects.toThrow();
      await conn.db.insert(creditLedgerEntries).values({
        id: `${owner}-new`,
        operationKey: `${owner}-new`,
        createdAt: new Date("2091-01-01T00:00:00Z"),
        userId: owner,
        billingPeriodId: period.id,
        entryType: "admin_adjustment",
        amount: 1,
        availableDelta: 1,
        reservedDelta: 0,
        consumedDelta: 0,
        reason: "New fixture",
      });
      const refreshed = await readCreditActivityPage(conn.db, owner, { page: 3, pageSize: 10 });
      expect(refreshed.total).toBe(22);
      expect(refreshed.items).toHaveLength(2);
      expect(
        await conn.db.select().from(billingPeriods).where(eq(billingPeriods.userId, owner)),
      ).toEqual(before);
      expect(
        await conn.db
          .select()
          .from(creditLedgerEntries)
          .where(eq(creditLedgerEntries.userId, owner)),
      ).toHaveLength(22);

      const orders = Array.from({ length: 11 }, (_, i) => ({
        id: `${owner}-payment-${String(i).padStart(2, "0")}`,
        orderId: `${owner}-order-${i}`,
        userId: owner,
        targetPlan: "pro" as const,
        purchaseKind: "activation" as const,
        amountIdr: 49000,
        creditsSnapshot: 1000,
        concurrentJobsSnapshot: 2,
        maxPagesSnapshot: 30,
        status: "failed" as const,
        createdAt: timestamp,
      }));
      await conn.db.insert(paymentOrders).values(orders);
      const payments = await readPaymentHistoryPage(conn.db, owner, firstPage);
      expect(payments.items).toHaveLength(10);
      expect(payments.total).toBe(11);
      expect(payments.items[0]?.id).toBe(orders[10]?.id);
      expect(
        (await readPaymentHistoryPage(conn.db, owner, { page: 2, pageSize: 10 })).items,
      ).toHaveLength(1);
      expect((await readPaymentHistoryPage(conn.db, other, firstPage)).total).toBe(0);
      const orderId = orders[0]?.orderId;
      if (!orderId) throw new Error("Expected payment fixture");
      expect(await readOwnedPaymentOrder(conn.db, other, orderId)).toBeNull();
      expect((await readOwnedPaymentOrder(conn.db, owner, orderId))?.status).toBe("failed");
      expect(
        await conn.db.select().from(paymentOrders).where(eq(paymentOrders.userId, owner)),
      ).toHaveLength(11);
    } finally {
      try {
        await conn.db.delete(users).where(eq(users.id, owner));
        await conn.db.delete(users).where(eq(users.id, other));
      } finally {
        await conn.pool.end();
      }
    }
  });
});
