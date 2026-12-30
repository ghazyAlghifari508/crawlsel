import { and, count, desc, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { creditLedgerEntries, creditOperations, scrapes } from "~/db/schema";
import {
  type BillingPage,
  type BillingPageRequest,
  billingPageBounds,
  billingPageRequestSchema,
} from "~/features/billing/pagination";
import type { CreditLedgerItem } from "~/features/billing/types";
import type { DbExecutor } from "./periods";

export async function listUserCreditLedger(
  db: Database,
  userId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<{ items: CreditLedgerItem[]; total: number }> {
  const limit = Math.min(Math.max(1, options.limit ?? 20), 100);
  const offset = Math.max(0, options.offset ?? 0);

  const [items, total] = await Promise.all([
    readLedgerRows(db, userId, limit, offset),
    countLedgerRows(db, userId),
  ]);
  return { items, total };
}

async function countLedgerRows(db: DbExecutor, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(creditLedgerEntries)
    .where(eq(creditLedgerEntries.userId, userId));
  return row?.total ?? 0;
}

async function readLedgerRows(
  db: DbExecutor,
  userId: string,
  limit: number,
  offset: number,
): Promise<CreditLedgerItem[]> {
  const rows = await db
    .select({
      id: creditLedgerEntries.id,
      entryType: creditLedgerEntries.entryType,
      amount: creditLedgerEntries.amount,
      availableDelta: creditLedgerEntries.availableDelta,
      reservedDelta: creditLedgerEntries.reservedDelta,
      consumedDelta: creditLedgerEntries.consumedDelta,
      reason: creditLedgerEntries.reason,
      billingPeriodId: creditLedgerEntries.billingPeriodId,
      paymentOrderId: creditLedgerEntries.paymentOrderId,
      createdAt: creditLedgerEntries.createdAt,
      scrapeReference: creditOperations.scrapeReference,
      scrapeMode: creditOperations.mode,
      scrapeDomain: scrapes.domain,
    })
    .from(creditLedgerEntries)
    .leftJoin(
      creditOperations,
      and(
        eq(creditLedgerEntries.creditOperationId, creditOperations.id),
        eq(creditOperations.userId, userId),
      ),
    )
    .leftJoin(scrapes, and(eq(creditOperations.scrapeId, scrapes.id), eq(scrapes.userId, userId)))
    .where(eq(creditLedgerEntries.userId, userId))
    .orderBy(desc(creditLedgerEntries.createdAt), desc(creditLedgerEntries.id))
    .limit(limit)
    .offset(offset);
  return rows.map((row) => ({
    id: row.id,
    entryType: row.entryType,
    amount: row.amount,
    availableDelta: row.availableDelta,
    reservedDelta: row.reservedDelta,
    consumedDelta: row.consumedDelta,
    reason: row.reason,
    billingPeriodId: row.billingPeriodId,
    scrapeReference: row.scrapeReference ?? null,
    scrapeDomain: row.scrapeDomain ?? null,
    scrapeMode: row.scrapeMode ?? null,
    paymentOrderId: row.paymentOrderId ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function readCreditActivityPage(
  db: Database,
  userId: string,
  input: BillingPageRequest,
): Promise<BillingPage<CreditLedgerItem>> {
  const request = billingPageRequestSchema.parse(input);
  return db.transaction(
    async (tx) => {
      const { offset, ...metadata } = billingPageBounds(await countLedgerRows(tx, userId), request);
      const items = await readLedgerRows(tx, userId, metadata.pageSize, offset);
      return { ...metadata, items };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
