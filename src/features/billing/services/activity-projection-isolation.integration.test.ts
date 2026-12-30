import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { billingPeriods, creditLedgerEntries, creditOperations, users } from "~/db/schema";
import { readCreditActivityProjectionPage } from "./activity-queries";
import { ensureUserBillingInitialized } from "./periods";

describe("credit activity projection tenant isolation", () => {
  it("never leaks or merges another user's credit_operation even if referenced by a ledger row", async () => {
    const conn = createDatabase(getTestDatabaseUrl());
    const owner = randomUUID();
    const other = randomUUID();
    try {
      await conn.db.insert(users).values([
        { id: owner, name: "Owner", email: `${owner}@example.test` },
        { id: other, name: "Other", email: `${other}@example.test` },
      ]);
      await ensureUserBillingInitialized(conn.db, owner, new Date("2026-12-01T00:00:00Z"));
      await ensureUserBillingInitialized(conn.db, other, new Date("2026-12-01T00:00:00Z"));

      const [ownerPeriod] = await conn.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, owner));
      const [otherPeriod] = await conn.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, other));
      if (!ownerPeriod || !otherPeriod) throw new Error("Expected initialized billing periods");

      const [otherOp] = await conn.db
        .insert(creditOperations)
        .values({
          userId: other,
          billingPeriodId: otherPeriod.id,
          scrapeId: null,
          scrapeReference: "other-secret-scrape",
          mode: "design",
          status: "settled",
          idempotencyKey: `other-k-${other}`,
          reservedCredits: 5,
          settledCredits: 5,
        })
        .returning();
      if (!otherOp) throw new Error("Expected other user operation");

      const [crossEntry] = await conn.db
        .insert(creditLedgerEntries)
        .values({
          operationKey: `cross-${owner}`,
          userId: owner,
          billingPeriodId: ownerPeriod.id,
          creditOperationId: otherOp.id,
          entryType: "consumption",
          amount: 5,
          availableDelta: 0,
          reservedDelta: -5,
          consumedDelta: 5,
          reason: "Cross-tenant guard fixture",
          createdAt: new Date("2026-12-26T08:00:00Z"),
        })
        .returning({ id: creditLedgerEntries.id });
      if (!crossEntry) throw new Error("Expected cross-tenant fixture entry");

      const page = await readCreditActivityProjectionPage(conn.db, owner, {
        page: 1,
        pageSize: 10,
        filter: "all",
      });
      const isolated = page.items.find((item) => item.id === `entry:${crossEntry.id}`);
      expect(isolated).toMatchObject({
        correlated: false,
        scrapeReference: null,
        scrapeMode: null,
        scrapeDomain: null,
      });
      expect(page.items.some((item) => item.id === `op:${otherOp.id}`)).toBe(false);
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
