import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import {
  billingPeriods,
  creditLedgerEntries,
  creditOperations,
  type InsertCreditLedgerEntryRow,
  scrapes,
  users,
} from "~/db/schema";
import { creditActivityPageRequestSchema } from "~/features/billing/pagination";
import type { CreditLedgerEntryType } from "~/features/billing/types";
import { readCreditActivityProjectionPage } from "./activity-queries";
import { readCreditActivityPage } from "./ledger-queries";
import { ensureUserBillingInitialized } from "./periods";

function ledgerRow(
  userId: string,
  billingPeriodId: string,
  operationKey: string,
  entryType: CreditLedgerEntryType,
  amount: number,
  createdAt: string,
  options: { creditOperationId?: string | null; reason?: string; availableDelta?: number } = {},
): InsertCreditLedgerEntryRow {
  const deltas =
    entryType === "reservation"
      ? { availableDelta: -amount, reservedDelta: amount, consumedDelta: 0 }
      : entryType === "consumption"
        ? { availableDelta: 0, reservedDelta: -amount, consumedDelta: amount }
        : entryType === "release"
          ? { availableDelta: amount, reservedDelta: -amount, consumedDelta: 0 }
          : {
              availableDelta: options.availableDelta ?? amount,
              reservedDelta: 0,
              consumedDelta: 0,
            };
  return {
    operationKey,
    userId,
    billingPeriodId,
    creditOperationId: options.creditOperationId ?? null,
    entryType,
    amount,
    ...deltas,
    reason: options.reason ?? "Controlled projection fixture",
    createdAt: new Date(createdAt),
  };
}

describe("logical credit activity projection and pagination", () => {
  it("projects correlated extraction lifecycles without double-counting, merging heuristics, or splitting pages", async () => {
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
      if (!ownerPeriod) throw new Error("Expected owner period");

      const scrapeSeed = [
        { path: "a", mode: "html" as const, status: "completed" as const },
        { path: "b", mode: "html" as const, status: "completed" as const },
        { path: "img", mode: "images" as const, status: "completed" as const },
        { path: "c1", mode: "crawl" as const, status: "completed" as const },
        { path: "c2", mode: "crawl" as const, status: "failed" as const },
        { path: "c3", mode: "crawl" as const, status: "extracting" as const },
      ];
      const insertedScrapes = await conn.db
        .insert(scrapes)
        .values(
          scrapeSeed.map((s) => ({
            userId: owner,
            sourceUrl: `https://example.com/${s.path}`,
            domain: "example.com",
            mode: s.mode,
            status: s.status,
          })),
        )
        .returning();
      const [htmlA, htmlB, imgScrape, crawlPartial, crawlReleased, crawlPending] = insertedScrapes;
      if (!htmlA || !htmlB || !imgScrape || !crawlPartial || !crawlReleased || !crawlPending) {
        throw new Error("Expected seeded scrapes");
      }

      const opSpecs = [
        {
          scrape: htmlA,
          status: "settled" as const,
          reserved: 2,
          settled: 2,
          rAt: "2026-12-29T10:00:00Z",
          sAt: "2026-12-29T10:00:10Z",
        },
        {
          scrape: htmlB,
          status: "settled" as const,
          reserved: 2,
          settled: 2,
          rAt: "2026-12-29T10:00:00Z",
          sAt: "2026-12-29T10:00:10Z",
        },
        {
          scrape: imgScrape,
          status: "settled" as const,
          reserved: 3,
          settled: 3,
          rAt: "2026-12-29T10:01:00Z",
          sAt: "2026-12-29T10:01:10Z",
        },
        {
          scrape: crawlPartial,
          status: "settled" as const,
          reserved: 50,
          settled: 32,
          rAt: "2026-12-20T09:00:00Z",
          sAt: "2026-12-29T11:00:00Z",
        },
        {
          scrape: crawlReleased,
          status: "released" as const,
          reserved: 5,
          settled: 0,
          rAt: "2026-12-28T09:00:00Z",
          sAt: null,
          relAt: "2026-12-28T09:01:00Z",
        },
        {
          scrape: crawlPending,
          status: "reserved" as const,
          reserved: 50,
          settled: null,
          rAt: "2026-12-29T12:00:00Z",
          sAt: null,
        },
      ];
      const insertedOps = await conn.db
        .insert(creditOperations)
        .values(
          opSpecs.map((spec) => ({
            userId: owner,
            billingPeriodId: ownerPeriod.id,
            scrapeId: spec.scrape.id,
            scrapeReference: spec.scrape.id,
            mode: spec.scrape.mode,
            status: spec.status,
            idempotencyKey: `k-${spec.scrape.id}`,
            reservedCredits: spec.reserved,
            settledCredits: spec.settled,
            reservedAt: new Date(spec.rAt),
            settledAt: spec.sAt ? new Date(spec.sAt) : null,
            releasedAt: spec.relAt ? new Date(spec.relAt) : null,
          })),
        )
        .returning();
      const [opHtmlA, opHtmlB, opImg, opPartial, opReleased, opPending] = insertedOps;
      if (!opHtmlA || !opHtmlB || !opImg || !opPartial || !opReleased || !opPending) {
        throw new Error("Expected seeded credit operations");
      }

      const pId = ownerPeriod.id;
      await conn.db.insert(creditLedgerEntries).values([
        // Two identical HTML jobs at exact same timestamps and domain — must stay separate!
        ledgerRow(owner, pId, `r-${opHtmlA.id}`, "reservation", 2, "2026-12-29T10:00:00Z", {
          creditOperationId: opHtmlA.id,
          reason: "HTML reserve",
        }),
        ledgerRow(owner, pId, `c-${opHtmlA.id}`, "consumption", 2, "2026-12-29T10:00:10Z", {
          creditOperationId: opHtmlA.id,
          reason: "HTML done",
        }),
        ledgerRow(owner, pId, `r-${opHtmlB.id}`, "reservation", 2, "2026-12-29T10:00:00Z", {
          creditOperationId: opHtmlB.id,
          reason: "HTML reserve",
        }),
        ledgerRow(owner, pId, `c-${opHtmlB.id}`, "consumption", 2, "2026-12-29T10:00:10Z", {
          creditOperationId: opHtmlB.id,
          reason: "HTML done",
        }),
        // Image extraction
        ledgerRow(owner, pId, `r-${opImg.id}`, "reservation", 3, "2026-12-29T10:01:00Z", {
          creditOperationId: opImg.id,
          reason: "Image reserve",
        }),
        ledgerRow(owner, pId, `c-${opImg.id}`, "consumption", 3, "2026-12-29T10:01:10Z", {
          creditOperationId: opImg.id,
          reason: "Image done",
        }),
        // Partially returned crawl whose reservation is older than raw page boundary
        ledgerRow(owner, pId, `r-${opPartial.id}`, "reservation", 50, "2026-12-20T09:00:00Z", {
          creditOperationId: opPartial.id,
          reason: "Crawl reserve",
        }),
        ledgerRow(owner, pId, `c-${opPartial.id}`, "consumption", 32, "2026-12-29T11:00:00Z", {
          creditOperationId: opPartial.id,
          reason: "Completed crawl",
        }),
        ledgerRow(owner, pId, `rel-${opPartial.id}`, "release", 18, "2026-12-29T11:00:00Z", {
          creditOperationId: opPartial.id,
          reason: "Completed crawl",
        }),
        // Fully returned reservation (returned to closed billing period)
        ledgerRow(owner, pId, `r-${opReleased.id}`, "reservation", 5, "2026-12-28T09:00:00Z", {
          creditOperationId: opReleased.id,
          reason: "Crawl reserve",
        }),
        ledgerRow(owner, pId, `rel-${opReleased.id}`, "release", 5, "2026-12-28T09:01:00Z", {
          creditOperationId: opReleased.id,
          reason: "Failed (returned to closed billing period)",
        }),
        // Pending extraction
        ledgerRow(owner, pId, `r-${opPending.id}`, "reservation", 50, "2026-12-29T12:00:00Z", {
          creditOperationId: opPending.id,
          reason: "Pending crawl",
        }),
        // Manual adjustment
        ledgerRow(owner, pId, `adj-${owner}-1`, "admin_adjustment", 500, "2026-12-27T08:00:00Z", {
          reason: "Manual credit adjustment",
        }),
        // Two legacy uncorrelated rows at exact same timestamp/amount/reason — must stay separate!
        ledgerRow(owner, pId, `leg-${owner}-1`, "consumption", 2, "2026-12-25T08:00:00Z", {
          reason: "Legacy extraction",
        }),
        ledgerRow(owner, pId, `leg-${owner}-2`, "reservation", 2, "2026-12-25T08:00:00Z", {
          reason: "Legacy extraction",
        }),
      ]);

      // Raw admin ledger remains untouched (1 initial allocation + 15 inserted = 16 rows)
      expect((await readCreditActivityPage(conn.db, owner, { page: 1, pageSize: 50 })).total).toBe(
        16,
      );

      // Logical activities: 6 correlated ops + 1 adjustment + 2 legacy + 1 initial allocation = 10
      const page1 = await readCreditActivityProjectionPage(conn.db, owner, {
        page: 1,
        pageSize: 10,
        filter: "all",
      });
      expect(page1.total).toBe(10);
      expect(page1.pageCount).toBe(1);
      expect(page1.items).toHaveLength(10);

      const byId = new Map(page1.items.map((item) => [item.id, item]));
      expect(byId.get(`op:${opHtmlA.id}`)).toMatchObject({
        correlated: true,
        state: "settled",
        reservedCredits: 2,
        consumedCredits: 2,
        returnedCredits: 0,
        finalCreditCost: 2,
      });
      expect(byId.get(`op:${opHtmlB.id}`)).toMatchObject({
        correlated: true,
        state: "settled",
        reservedCredits: 2,
        consumedCredits: 2,
        returnedCredits: 0,
        finalCreditCost: 2,
      });
      expect(byId.get(`op:${opImg.id}`)).toMatchObject({
        correlated: true,
        state: "settled",
        reservedCredits: 3,
        consumedCredits: 3,
        finalCreditCost: 3,
      });
      expect(byId.get(`op:${opPartial.id}`)).toMatchObject({
        correlated: true,
        state: "partially_returned",
        reservedCredits: 50,
        consumedCredits: 32,
        returnedCredits: 18,
        finalCreditCost: 32,
      });
      expect(byId.get(`op:${opReleased.id}`)).toMatchObject({
        correlated: true,
        state: "returned",
        reservedCredits: 5,
        consumedCredits: 0,
        returnedCredits: 5,
        finalCreditCost: 0,
        returnedToClosedPeriod: true,
      });
      expect(byId.get(`op:${opPending.id}`)).toMatchObject({
        correlated: true,
        state: "pending",
        reservedCredits: 50,
        openReservedCredits: 50,
        finalCreditCost: null,
      });

      expect(page1.items.filter((i) => !i.correlated && i.kind === "extraction")).toHaveLength(2);

      // Pagination never splits correlated ops across pages (pageSize 4 -> 4, 4, 2)
      const [p1, p2, p3] = await Promise.all([
        readCreditActivityProjectionPage(conn.db, owner, { page: 1, pageSize: 4, filter: "all" }),
        readCreditActivityProjectionPage(conn.db, owner, { page: 2, pageSize: 4, filter: "all" }),
        readCreditActivityProjectionPage(conn.db, owner, { page: 3, pageSize: 4, filter: "all" }),
      ]);
      const allIds = [...p1.items, ...p2.items, ...p3.items].map((i) => i.id);
      expect(allIds).toHaveLength(10);
      expect(new Set(allIds).size).toBe(10);
      expect(p1.items.find((i) => i.id === `op:${opPartial.id}`)?.entries).toHaveLength(3);

      // Server-side filters
      expect(
        (
          await readCreditActivityProjectionPage(conn.db, owner, {
            page: 1,
            pageSize: 10,
            filter: "extractions",
          })
        ).total,
      ).toBe(8);
      expect(
        (
          await readCreditActivityProjectionPage(conn.db, owner, {
            page: 1,
            pageSize: 10,
            filter: "allocations",
          })
        ).total,
      ).toBe(1);
      expect(
        (
          await readCreditActivityProjectionPage(conn.db, owner, {
            page: 1,
            pageSize: 10,
            filter: "adjustments",
          })
        ).total,
      ).toBe(1);

      // Invalid filter rejected by Zod
      expect(
        creditActivityPageRequestSchema.safeParse({ page: 1, pageSize: 10, filter: "invalid" })
          .success,
      ).toBe(false);

      // Account isolation
      const otherPage = await readCreditActivityProjectionPage(conn.db, other, {
        page: 1,
        pageSize: 10,
        filter: "all",
      });
      expect(otherPage.total).toBe(1);
      expect(otherPage.items[0]?.kind).toBe("allocation");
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
