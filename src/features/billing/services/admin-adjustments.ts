import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { ServerEnv } from "~/config/env.server";
import type { Database } from "~/db/index.server";
import {
  adminAuditLogs,
  billingPeriods,
  creditLedgerEntries,
  type InsertAdminAuditLogRow,
  type InsertCreditLedgerEntryRow,
  users,
} from "~/db/schema";
import { isAdminIdentity } from "~/features/admin/auth.server";
import {
  availableCreditsOf,
  reconcileUserBillingPeriodsInTx,
  toBillingPeriodSummary,
} from "~/features/billing/services/periods";
import type { BillingPeriodSummary } from "~/features/billing/types";
import { ExtractionError, ForbiddenError } from "~/lib/errors";

export const adminCreditAdjustmentSchema = z.object({
  delta: z
    .number()
    .int()
    .refine((value) => value !== 0 && Math.abs(value) <= 100_000, {
      message: "Delta must be a non-zero integer between -100,000 and 100,000.",
    }),
  reason: z.string().trim().min(4, "Reason must be at least 4 characters.").max(240),
  idempotencyKey: z.string().trim().min(12).max(100),
});

export interface ApplyAdminCreditAdjustmentInput {
  db: Database;
  env: Pick<ServerEnv, "ADMIN_EMAILS">;
  adminUserId: string;
  adminEmail: string;
  targetUserId: string;
  delta: number;
  reason: string;
  idempotencyKey: string;
  now?: Date;
}

export interface ApplyAdminCreditAdjustmentResult {
  applied: boolean;
  period: BillingPeriodSummary;
  auditLogId: string;
}

/**
 * Applies a validated, bounded credit adjustment inside one transaction with an
 * immutable credit ledger entry and admin audit log. Prevents negative
 * available credits and protects active job reservations.
 */
export async function applyAdminCreditAdjustment(
  input: ApplyAdminCreditAdjustmentInput,
): Promise<ApplyAdminCreditAdjustmentResult> {
  const allowed = await isAdminIdentity(input.db, input.adminUserId, input.env);
  if (!allowed) {
    throw new ForbiddenError("Administrator access is required to adjust credits.");
  }

  const parsed = adminCreditAdjustmentSchema.safeParse({
    delta: input.delta,
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
  });
  if (!parsed.success) {
    throw new ExtractionError(
      "INVALID_REQUEST",
      parsed.error.issues[0]?.message ?? "Invalid credit adjustment request.",
    );
  }

  const { delta, reason, idempotencyKey } = parsed.data;
  const now = input.now ?? new Date();
  const operationKey = `admin_adj:${input.adminUserId}:${idempotencyKey}`;

  return input.db.transaction(async (tx) => {
    // Lock the account first: repeated requests then run one after another and
    // each sees the audit row the previous one committed.
    const [target] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, input.targetUserId))
      .for("update")
      .limit(1);
    if (!target) {
      throw new ExtractionError("INVALID_REQUEST", "User account was not found.");
    }

    const [existingAudit] = await tx
      .select({
        id: adminAuditLogs.id,
        targetUserId: adminAuditLogs.targetUserId,
        creditDelta: adminAuditLogs.creditDelta,
      })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.actorUserId, input.adminUserId),
          eq(adminAuditLogs.action, "credit_adjustment"),
          eq(adminAuditLogs.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);
    if (
      existingAudit &&
      (existingAudit.targetUserId !== input.targetUserId || existingAudit.creditDelta !== delta)
    ) {
      throw new ExtractionError(
        "INVALID_REQUEST",
        "This idempotency key was already used for a different adjustment.",
      );
    }

    const { activePeriod } = await reconcileUserBillingPeriodsInTx(tx, input.targetUserId, now);

    if (existingAudit) {
      return {
        applied: false,
        period: toBillingPeriodSummary(activePeriod),
        auditLogId: existingAudit.id,
      };
    }

    const currentAvailable = availableCreditsOf(activePeriod);
    if (currentAvailable + delta < 0) {
      throw new ExtractionError(
        "INVALID_REQUEST",
        `Adjustment of ${delta} would drop available balance below zero (maximum deduction is -${currentAvailable}).`,
      );
    }

    const [updatedPeriod] = await tx
      .update(billingPeriods)
      .set({
        creditsAdjusted: sql`${billingPeriods.creditsAdjusted} + ${delta}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(billingPeriods.id, activePeriod.id),
          sql`(${billingPeriods.allocatedCredits} + ${billingPeriods.creditsAdjusted} + ${delta}) >= (${billingPeriods.creditsUsed} + ${billingPeriods.creditsReserved})`,
        ),
      )
      .returning();

    if (!updatedPeriod) {
      throw new ExtractionError(
        "INVALID_REQUEST",
        "Credit adjustment conflicts with current reserved or consumed balance.",
      );
    }

    await tx
      .insert(creditLedgerEntries)
      .values({
        operationKey,
        userId: input.targetUserId,
        billingPeriodId: updatedPeriod.id,
        entryType: "admin_adjustment",
        amount: Math.abs(delta),
        availableDelta: delta,
        reservedDelta: 0,
        consumedDelta: 0,
        reason,
      } satisfies InsertCreditLedgerEntryRow)
      .onConflictDoNothing({ target: creditLedgerEntries.operationKey });

    const [audit] = await tx
      .insert(adminAuditLogs)
      .values({
        actorUserId: input.adminUserId,
        actorEmail: input.adminEmail,
        targetUserId: input.targetUserId,
        action: "credit_adjustment",
        idempotencyKey,
        creditDelta: delta,
        reason,
        metadata: {
          billingPeriodId: updatedPeriod.id,
          plan: updatedPeriod.plan,
          previousAvailable: currentAvailable,
          newAvailable: availableCreditsOf(updatedPeriod),
        },
      } satisfies InsertAdminAuditLogRow)
      .returning({ id: adminAuditLogs.id });

    if (!audit) {
      throw new ExtractionError("STORAGE_FAILED", "Could not persist admin audit record.");
    }

    return {
      applied: true,
      period: toBillingPeriodSummary(updatedPeriod),
      auditLogId: audit.id,
    };
  });
}
