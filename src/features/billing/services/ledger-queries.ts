import { count, desc, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { creditLedgerEntries, creditOperations, scrapes } from "~/db/schema";
import type { CreditLedgerItem } from "~/features/billing/types";

export async function listUserCreditLedger(
  db: Database,
  userId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<{ items: CreditLedgerItem[]; total: number }> {
  const limit = Math.min(Math.max(1, options.limit ?? 20), 100);
  const offset = Math.max(0, options.offset ?? 0);

  const [rows, totalRows] = await Promise.all([
    db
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
      .leftJoin(creditOperations, eq(creditLedgerEntries.creditOperationId, creditOperations.id))
      .leftJoin(scrapes, eq(creditOperations.scrapeId, scrapes.id))
      .where(eq(creditLedgerEntries.userId, userId))
      .orderBy(desc(creditLedgerEntries.createdAt), desc(creditLedgerEntries.id))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(creditLedgerEntries)
      .where(eq(creditLedgerEntries.userId, userId)),
  ]);

  return {
    items: rows.map((row) => ({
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
    })),
    total: Number(totalRows[0]?.total ?? 0),
  };
}
