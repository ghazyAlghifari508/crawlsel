import { and, count, eq, sql } from "drizzle-orm";
import {
  type BillingPeriodRow,
  billingPeriods,
  type CreditOperationRow,
  creditLedgerEntries,
  creditOperations,
  type InsertCreditLedgerEntryRow,
  type InsertCreditOperationRow,
  scrapeArtifacts,
  scrapeDocuments,
  scrapePages,
} from "~/db/schema";
import { EXTRACTION_CREDIT_COSTS, getPlanDefinition } from "~/features/billing/catalog";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";
import { ExtractionError } from "~/lib/errors";
import { availableCreditsOf, type DbExecutor } from "./periods";

export interface ReserveScrapeCreditsInput {
  userId: string;
  period: BillingPeriodRow;
  scrapeId: string;
  mode: ScrapeMode;
  requiredCredits: number;
  idempotencyKey: string;
  reason: string;
  now?: Date;
}

export async function reserveScrapeCreditsInTx(
  tx: DbExecutor,
  input: ReserveScrapeCreditsInput,
): Promise<CreditOperationRow> {
  const now = input.now ?? new Date();
  const [existing] = await tx
    .select()
    .from(creditOperations)
    .where(
      and(
        eq(creditOperations.userId, input.userId),
        eq(creditOperations.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);
  if (existing) {
    return existing;
  }

  const available = availableCreditsOf(input.period);
  if (available < input.requiredCredits) {
    throw new ExtractionError(
      "INSUFFICIENT_CREDITS",
      `Insufficient credits: this extraction requires ${input.requiredCredits} credits, but only ${available} are available.`,
      {
        requiredCredits: input.requiredCredits,
        availableCredits: available,
        plan: getPlanDefinition(input.period.plan).name,
      },
    );
  }

  const [updatedPeriod] = await tx
    .update(billingPeriods)
    .set({
      creditsReserved: sql`${billingPeriods.creditsReserved} + ${input.requiredCredits}`,
      updatedAt: now,
    })
    .where(
      and(
        eq(billingPeriods.id, input.period.id),
        eq(billingPeriods.userId, input.userId),
        eq(billingPeriods.status, "active"),
        sql`(${billingPeriods.allocatedCredits} + ${billingPeriods.creditsAdjusted} - ${billingPeriods.creditsUsed} - ${billingPeriods.creditsReserved}) >= ${input.requiredCredits}`,
      ),
    )
    .returning();

  if (!updatedPeriod) {
    throw new ExtractionError(
      "INSUFFICIENT_CREDITS",
      `Insufficient credits: this extraction requires ${input.requiredCredits} credits.`,
      {
        requiredCredits: input.requiredCredits,
        availableCredits: available,
        plan: getPlanDefinition(input.period.plan).name,
      },
    );
  }

  const [operation] = await tx
    .insert(creditOperations)
    .values({
      userId: input.userId,
      billingPeriodId: input.period.id,
      scrapeId: input.scrapeId,
      scrapeReference: input.scrapeId,
      mode: input.mode,
      status: "reserved",
      idempotencyKey: input.idempotencyKey,
      reservedCredits: input.requiredCredits,
      reservedAt: now,
    } satisfies InsertCreditOperationRow)
    .returning();

  if (!operation) {
    throw new ExtractionError("STORAGE_FAILED", "Could not record credit reservation.");
  }

  await tx
    .insert(creditLedgerEntries)
    .values({
      operationKey: `reserve:${operation.id}`,
      userId: input.userId,
      billingPeriodId: input.period.id,
      creditOperationId: operation.id,
      entryType: "reservation",
      amount: input.requiredCredits,
      availableDelta: -input.requiredCredits,
      reservedDelta: input.requiredCredits,
      consumedDelta: 0,
      reason: input.reason,
    } satisfies InsertCreditLedgerEntryRow)
    .onConflictDoNothing({ target: creditLedgerEntries.operationKey });

  return operation;
}

export interface SettleScrapeCreditsInput {
  scrapeId: string;
  userId: string;
  mode: ScrapeMode;
  outcome: "completed" | "failed";
  reason: string;
  now?: Date;
}

/**
 * Atomically settles or releases an active reservation against its originating
 * billing period. Returns null when no active reservation exists (e.g. legacy
 * pre-monetization jobs or already-settled operations).
 */
export async function settleScrapeCreditsInTx(
  tx: DbExecutor,
  input: SettleScrapeCreditsInput,
): Promise<CreditOperationRow | null> {
  const now = input.now ?? new Date();
  const [operation] = await tx
    .select()
    .from(creditOperations)
    .where(
      and(
        eq(creditOperations.scrapeId, input.scrapeId),
        eq(creditOperations.userId, input.userId),
        eq(creditOperations.status, "reserved"),
      ),
    )
    .for("update")
    .limit(1);

  if (!operation) {
    return null;
  }

  const [originPeriod] = await tx
    .select()
    .from(billingPeriods)
    .where(
      and(
        eq(billingPeriods.id, operation.billingPeriodId),
        eq(billingPeriods.userId, input.userId),
      ),
    )
    .for("update")
    .limit(1);

  if (!originPeriod) {
    throw new ExtractionError("STORAGE_FAILED", "Originating billing period was not found.");
  }

  let measuredUnits = 0;
  let chargedCredits = 0;

  if (input.outcome === "completed") {
    if (input.mode === "crawl") {
      const [pageCountRow] = await tx
        .select({ total: count() })
        .from(scrapePages)
        .where(
          and(
            eq(scrapePages.scrapeId, input.scrapeId),
            eq(scrapePages.userId, input.userId),
            eq(scrapePages.status, "completed"),
          ),
        );
      measuredUnits = Number(pageCountRow?.total ?? 0);
      chargedCredits = Math.min(
        operation.reservedCredits,
        Math.max(0, measuredUnits * EXTRACTION_CREDIT_COSTS.crawl.creditsPerPage),
      );
    } else {
      measuredUnits = 1;
      chargedCredits = operation.reservedCredits;
    }
  }

  const releasedCredits = operation.reservedCredits - chargedCredits;
  const finalStatus = chargedCredits > 0 ? "settled" : "released";

  await tx
    .update(billingPeriods)
    .set({
      creditsReserved: sql`${billingPeriods.creditsReserved} - ${operation.reservedCredits}`,
      creditsUsed: sql`${billingPeriods.creditsUsed} + ${chargedCredits}`,
      updatedAt: now,
    })
    .where(eq(billingPeriods.id, originPeriod.id));

  const [settled] = await tx
    .update(creditOperations)
    .set({
      status: finalStatus,
      settledCredits: chargedCredits,
      measuredUnits,
      settlementReason: input.reason,
      settledAt: chargedCredits > 0 ? now : null,
      releasedAt: releasedCredits > 0 ? now : null,
      updatedAt: now,
    })
    .where(and(eq(creditOperations.id, operation.id), eq(creditOperations.status, "reserved")))
    .returning();

  if (!settled) {
    throw new ExtractionError("STORAGE_FAILED", "Credit operation settlement conflict.");
  }

  if (chargedCredits > 0) {
    await tx
      .insert(creditLedgerEntries)
      .values({
        operationKey: `consume:${operation.id}`,
        userId: input.userId,
        billingPeriodId: originPeriod.id,
        creditOperationId: operation.id,
        entryType: "consumption",
        amount: chargedCredits,
        availableDelta: 0,
        reservedDelta: -chargedCredits,
        consumedDelta: chargedCredits,
        reason: input.reason,
      } satisfies InsertCreditLedgerEntryRow)
      .onConflictDoNothing({ target: creditLedgerEntries.operationKey });
  }

  if (releasedCredits > 0) {
    const expiredNote =
      originPeriod.status === "active" ? "" : " (returned to closed billing period)";
    await tx
      .insert(creditLedgerEntries)
      .values({
        operationKey: `release:${operation.id}`,
        userId: input.userId,
        billingPeriodId: originPeriod.id,
        creditOperationId: operation.id,
        entryType: "release",
        amount: releasedCredits,
        availableDelta: releasedCredits,
        reservedDelta: -releasedCredits,
        consumedDelta: 0,
        reason: `${input.reason}${expiredNote}`,
      } satisfies InsertCreditLedgerEntryRow)
      .onConflictDoNothing({ target: creditLedgerEntries.operationKey });
  }

  return settled;
}

/**
 * Reconciles an extraction job's active reservation when the user deletes it.
 * Completed jobs never refund consumed credits; active jobs settle based on
 * whether completed work has already been persisted.
 */
export async function reconcileDeletedScrapeCreditsInTx(
  tx: DbExecutor,
  input: {
    scrapeId: string;
    userId: string;
    mode: ScrapeMode;
    status: ScrapeStatus;
    now?: Date;
  },
): Promise<CreditOperationRow | null> {
  if (input.status === "completed") {
    return settleScrapeCreditsInTx(tx, {
      scrapeId: input.scrapeId,
      userId: input.userId,
      mode: input.mode,
      outcome: "completed",
      reason: "Settled completed extraction before deletion",
      now: input.now,
    });
  }
  if (input.status === "failed") {
    return settleScrapeCreditsInTx(tx, {
      scrapeId: input.scrapeId,
      userId: input.userId,
      mode: input.mode,
      outcome: "failed",
      reason: "Released failed extraction before deletion",
      now: input.now,
    });
  }

  let hasCompletedWork = false;
  if (input.mode === "crawl") {
    const [pageRow] = await tx
      .select({ total: count() })
      .from(scrapePages)
      .where(
        and(
          eq(scrapePages.scrapeId, input.scrapeId),
          eq(scrapePages.userId, input.userId),
          eq(scrapePages.status, "completed"),
        ),
      );
    hasCompletedWork = Number(pageRow?.total ?? 0) > 0;
  } else if (input.mode === "html") {
    const [artifact] = await tx
      .select({ id: scrapeArtifacts.id })
      .from(scrapeArtifacts)
      .where(
        and(
          eq(scrapeArtifacts.scrapeId, input.scrapeId),
          eq(scrapeArtifacts.userId, input.userId),
          eq(scrapeArtifacts.kind, "html"),
          eq(scrapeArtifacts.status, "active"),
        ),
      )
      .limit(1);
    hasCompletedWork = Boolean(artifact);
  } else if (input.mode === "design") {
    const [doc] = await tx
      .select({ id: scrapeDocuments.id })
      .from(scrapeDocuments)
      .where(
        and(eq(scrapeDocuments.scrapeId, input.scrapeId), eq(scrapeDocuments.userId, input.userId)),
      )
      .limit(1);
    hasCompletedWork = Boolean(doc);
  } else if (input.mode === "images") {
    const [imageArtifact] = await tx
      .select({ id: scrapeArtifacts.id })
      .from(scrapeArtifacts)
      .where(
        and(
          eq(scrapeArtifacts.scrapeId, input.scrapeId),
          eq(scrapeArtifacts.userId, input.userId),
          eq(scrapeArtifacts.kind, "image"),
          eq(scrapeArtifacts.status, "active"),
        ),
      )
      .limit(1);
    hasCompletedWork = Boolean(imageArtifact);
  }

  return settleScrapeCreditsInTx(tx, {
    scrapeId: input.scrapeId,
    userId: input.userId,
    mode: input.mode,
    outcome: hasCompletedWork ? "completed" : "failed",
    reason: hasCompletedWork
      ? "Settled persisted extraction work upon deletion"
      : "Released unused reservation upon active-job deletion",
    now: input.now,
  });
}
