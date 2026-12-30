import { and, asc, eq, lte } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type BillingPeriodRow,
  billingPeriods,
  creditLedgerEntries,
  type InsertBillingPeriodRow,
  type InsertCreditLedgerEntryRow,
  users,
} from "~/db/schema";
import { getPlanDefinition, type PlanId } from "~/features/billing/catalog";
import type { BillingPeriodSummary } from "~/features/billing/types";

type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DbExecutor = Database | DbTransaction;

/**
 * Computes a UTC calendar-month anniversary timestamp with explicit month-end
 * clamping (for example Jan 31 + 1 month -> Feb 28 in non-leap years, Feb 29
 * in leap years) while preserving the anchor day when supplied.
 */
export function addCalendarMonthsUtc(
  anchor: Date,
  months: number,
  targetDayOfMonth?: number,
): Date {
  const dayPreference = targetDayOfMonth ?? anchor.getUTCDate();
  const baseYear = anchor.getUTCFullYear();
  const baseMonth = anchor.getUTCMonth();
  const totalMonths = baseYear * 12 + baseMonth + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(1, dayPreference), daysInTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

export function availableCreditsOf(
  period: Pick<
    BillingPeriodRow,
    "allocatedCredits" | "creditsAdjusted" | "creditsUsed" | "creditsReserved"
  >,
): number {
  return Math.max(
    0,
    period.allocatedCredits + period.creditsAdjusted - period.creditsUsed - period.creditsReserved,
  );
}

export function toBillingPeriodSummary(row: BillingPeriodRow): BillingPeriodSummary {
  const plan = getPlanDefinition(row.plan);
  return {
    id: row.id,
    plan: row.plan,
    planName: plan.name,
    status: row.status,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    allocatedCredits: row.allocatedCredits,
    adjustedCredits: row.creditsAdjusted,
    consumedCredits: row.creditsUsed,
    reservedCredits: row.creditsReserved,
    availableCredits: availableCreditsOf(row),
    concurrentJobsLimit: row.concurrentJobsLimit,
    maxPagesPerCrawl: row.maxPagesPerCrawl,
    priceIdrSnapshot: row.priceIdrSnapshot,
    allocationGrantedAt: row.allocationGrantedAt ? row.allocationGrantedAt.toISOString() : null,
    isPaymentBacked: row.paymentOrderId !== null,
  };
}

export interface CreateBillingPeriodInput {
  userId: string;
  plan: PlanId;
  status: "active" | "scheduled";
  periodStart: Date;
  periodEnd: Date;
  anchorDay: number;
  operationIdempotencyKey: string;
  paymentOrderId?: string;
  snapshot?: {
    priceIdr: number;
    allocatedCredits: number;
    concurrentJobsLimit: number;
    maxPagesPerCrawl: number;
  };
  now?: Date;
}

export async function insertBillingPeriodInTx(
  tx: DbExecutor,
  input: CreateBillingPeriodInput,
): Promise<BillingPeriodRow> {
  const now = input.now ?? input.periodStart;
  const planDef = getPlanDefinition(input.plan);
  const priceIdrSnapshot = input.snapshot?.priceIdr ?? planDef.monthlyPriceIdr;
  const allocatedCredits = input.snapshot?.allocatedCredits ?? planDef.monthlyCredits;
  const concurrentJobsLimit =
    input.snapshot?.concurrentJobsLimit ?? planDef.entitlements.concurrentJobs;
  const maxPagesPerCrawl =
    input.snapshot?.maxPagesPerCrawl ?? planDef.entitlements.maxPagesPerCrawl;
  const grantNow = input.status === "active";

  const [inserted] = await tx
    .insert(billingPeriods)
    .values({
      userId: input.userId,
      plan: input.plan,
      status: input.status,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      anchorDay: input.anchorDay,
      priceIdrSnapshot,
      allocatedCredits,
      concurrentJobsLimit,
      maxPagesPerCrawl,
      creditsUsed: 0,
      creditsReserved: 0,
      creditsAdjusted: 0,
      allocationGrantedAt: grantNow ? now : null,
      paymentOrderId: input.paymentOrderId ?? null,
      operationIdempotencyKey: input.operationIdempotencyKey,
    } satisfies InsertBillingPeriodRow)
    .onConflictDoNothing({ target: billingPeriods.operationIdempotencyKey })
    .returning();

  const period =
    inserted ??
    (
      await tx
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.operationIdempotencyKey, input.operationIdempotencyKey))
        .limit(1)
    )[0];

  if (!period) {
    throw new Error("Failed to persist billing period");
  }

  if (grantNow && allocatedCredits > 0) {
    await grantPeriodAllocationInTx(tx, {
      period,
      reason: `${planDef.name} monthly credit allocation`,
    });
  }

  return period;
}

async function grantPeriodAllocationInTx(
  tx: DbExecutor,
  input: { period: BillingPeriodRow; reason: string },
): Promise<void> {
  if (input.period.allocatedCredits <= 0) return;
  await tx
    .insert(creditLedgerEntries)
    .values({
      operationKey: `alloc:${input.period.id}`,
      userId: input.period.userId,
      billingPeriodId: input.period.id,
      paymentOrderId: input.period.paymentOrderId,
      entryType: "allocation",
      amount: input.period.allocatedCredits,
      availableDelta: input.period.allocatedCredits,
      reservedDelta: 0,
      consumedDelta: 0,
      reason: input.reason,
    } satisfies InsertCreditLedgerEntryRow)
    .onConflictDoNothing({ target: creditLedgerEntries.operationKey });
}

async function lockUserRowInTx(tx: DbExecutor, userId: string): Promise<boolean> {
  const [user] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for("update")
    .limit(1);
  return Boolean(user);
}

/**
 * Ensures a newly registered or existing user receives their initial Free plan
 * and 50 monthly credits exactly once. Safe to invoke repeatedly or concurrently.
 */
export async function ensureUserBillingInitialized(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<BillingPeriodRow | null> {
  return db.transaction(async (tx) => {
    const exists = await lockUserRowInTx(tx, userId);
    if (!exists) return null;

    const [active] = await tx
      .select()
      .from(billingPeriods)
      .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "active")))
      .limit(1);
    if (active) return active;

    const [anyExisting] = await tx
      .select({ id: billingPeriods.id })
      .from(billingPeriods)
      .where(eq(billingPeriods.userId, userId))
      .limit(1);
    if (anyExisting) {
      const reconciled = await reconcileUserBillingPeriodsInTx(tx, userId, now);
      return reconciled.activePeriod;
    }

    return insertBillingPeriodInTx(tx, {
      userId,
      plan: "free",
      status: "active",
      periodStart: now,
      periodEnd: addCalendarMonthsUtc(now, 1),
      anchorDay: now.getUTCDate(),
      operationIdempotencyKey: `initial_free:${userId}`,
      now,
    });
  });
}

export interface ReconciledBillingPeriods {
  activePeriod: BillingPeriodRow;
  scheduledPeriod: BillingPeriodRow | null;
}

/**
 * Reconciles active and scheduled periods for one user inside a locked
 * transaction. Caller must hold the user lock or run inside a serializable/user-locked tx.
 */
export async function reconcileUserBillingPeriodsInTx(
  tx: DbExecutor,
  userId: string,
  now: Date = new Date(),
): Promise<ReconciledBillingPeriods> {
  const userExists = await lockUserRowInTx(tx, userId);
  if (!userExists) {
    throw new Error("User not found for billing reconciliation");
  }

  const activeRows = await tx
    .select()
    .from(billingPeriods)
    .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "active")))
    .for("update")
    .limit(1);
  let active: BillingPeriodRow | undefined = activeRows[0];

  const scheduledRows = await tx
    .select()
    .from(billingPeriods)
    .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "scheduled")))
    .for("update")
    .limit(1);
  let scheduled: BillingPeriodRow | undefined = scheduledRows[0];

  if (!active) {
    if (scheduled && scheduled.periodStart.getTime() <= now.getTime()) {
      const [activated] = await tx
        .update(billingPeriods)
        .set({
          status: "active",
          allocationGrantedAt: scheduled.allocationGrantedAt ?? now,
          updatedAt: now,
        })
        .where(eq(billingPeriods.id, scheduled.id))
        .returning();
      if (!activated) throw new Error("Failed to activate scheduled period");
      await grantPeriodAllocationInTx(tx, {
        period: activated,
        reason: `${getPlanDefinition(activated.plan).name} scheduled period allocation`,
      });
      active = activated;
      scheduled = undefined;
    } else {
      const [existingInitial] = await tx
        .select({ id: billingPeriods.id })
        .from(billingPeriods)
        .where(eq(billingPeriods.operationIdempotencyKey, `initial_free:${userId}`))
        .limit(1);
      const opKey = existingInitial
        ? `free_resume:${userId}:${now.toISOString()}:${crypto.randomUUID()}`
        : `initial_free:${userId}`;
      active = await insertBillingPeriodInTx(tx, {
        userId,
        plan: "free",
        status: "active",
        periodStart: now,
        periodEnd: addCalendarMonthsUtc(now, 1),
        anchorDay: now.getUTCDate(),
        operationIdempotencyKey: opKey,
        now,
      });
      return { activePeriod: active, scheduledPeriod: scheduled ?? null };
    }
  }

  while (active.periodEnd.getTime() <= now.getTime()) {
    const expiredPeriod = active;
    await tx
      .update(billingPeriods)
      .set({ status: "expired", updatedAt: now })
      .where(eq(billingPeriods.id, expiredPeriod.id));

    if (scheduled) {
      const [activated] = await tx
        .update(billingPeriods)
        .set({
          status: "active",
          allocationGrantedAt: scheduled.allocationGrantedAt ?? now,
          updatedAt: now,
        })
        .where(eq(billingPeriods.id, scheduled.id))
        .returning();
      if (!activated) throw new Error("Failed to promote scheduled period");
      await grantPeriodAllocationInTx(tx, {
        period: activated,
        reason: `${getPlanDefinition(activated.plan).name} scheduled period allocation`,
      });
      active = activated;
      scheduled = undefined;
      continue;
    }

    // Expired without a scheduled renewal or downgrade: roll directly into a
    // single fresh Free period starting now (missed months never stack).
    active = await insertBillingPeriodInTx(tx, {
      userId,
      plan: "free",
      status: "active",
      periodStart: now,
      periodEnd: addCalendarMonthsUtc(now, 1),
      anchorDay: now.getUTCDate(),
      operationIdempotencyKey: `free_rollover:${userId}:${expiredPeriod.id}`,
      now,
    });
    break;
  }

  return { activePeriod: active, scheduledPeriod: scheduled ?? null };
}

/**
 * Worker-safe batch reconciliation for elapsed active periods. Idempotent and
 * concurrency-safe via per-user locks inside each transaction.
 */
export async function reconcileDueBillingPeriods(
  db: Database,
  options: { now?: Date; limit?: number } = {},
): Promise<{ reconciledUsers: number }> {
  const now = options.now ?? new Date();
  const limit = Math.min(Math.max(1, options.limit ?? 50), 200);
  const due = await db
    .select({ userId: billingPeriods.userId })
    .from(billingPeriods)
    .where(and(eq(billingPeriods.status, "active"), lte(billingPeriods.periodEnd, now)))
    .orderBy(asc(billingPeriods.periodEnd))
    .limit(limit);

  let reconciledUsers = 0;
  const seen = new Set<string>();
  for (const row of due) {
    if (seen.has(row.userId)) continue;
    seen.add(row.userId);
    await db.transaction(async (tx) => {
      await reconcileUserBillingPeriodsInTx(tx, row.userId, now);
    });
    reconciledUsers += 1;
  }
  return { reconciledUsers };
}
