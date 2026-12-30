import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type BillingPeriodRow,
  billingPeriods,
  type PaymentOrderRow,
  paymentOrders,
  scrapes,
} from "~/db/schema";
import {
  getPaidPlanDefinition,
  getPlanDefinition,
  PAID_PLAN_IDS,
  type PaidPlanId,
} from "~/features/billing/catalog";
import type {
  BillingAccountSummary,
  PlanActionEligibility,
  PurchaseKind,
} from "~/features/billing/types";
import { ACTIVE_SCRAPE_STATUSES } from "~/features/scrape/types/status";
import { ExtractionError } from "~/lib/errors";
import {
  addCalendarMonthsUtc,
  type DbExecutor,
  insertBillingPeriodInTx,
  reconcileUserBillingPeriodsInTx,
  toBillingPeriodSummary,
} from "./periods";

export type PlanEligibilityInput = {
  activePlan: BillingPeriodRow["plan"];
  scheduledPlan: BillingPeriodRow["plan"] | null;
  pendingOrder: Pick<PaymentOrderRow, "orderId" | "targetPlan" | "purchaseKind"> | null;
};

function ineligible(
  targetPlan: PaidPlanId,
  purchaseKind: PurchaseKind | null,
  reasonCode: Exclude<PlanActionEligibility["reasonCode"], "eligible">,
  message: string,
): PlanActionEligibility {
  const def = getPaidPlanDefinition(targetPlan);
  return {
    targetPlan,
    allowed: false,
    purchaseKind,
    reasonCode,
    message,
    priceIdr: def.monthlyPriceIdr,
    monthlyCredits: def.monthlyCredits,
    startsImmediately: false,
    replacesCurrentCredits: false,
  };
}

/**
 * Authoritative pure transition resolver used by pricing, checkout creation,
 * and account billing summaries. Rejects duplicate/conflicting scheduled changes
 * and exposes honest timing/credit semantics.
 */
export function resolvePlanEligibility(
  input: PlanEligibilityInput,
): Record<PaidPlanId, PlanActionEligibility> {
  const result = {} as Record<PaidPlanId, PlanActionEligibility>;

  for (const targetPlan of PAID_PLAN_IDS) {
    const def = getPaidPlanDefinition(targetPlan);

    if (input.pendingOrder) {
      result[targetPlan] = ineligible(
        targetPlan,
        null,
        "pending_checkout_exists",
        `Complete or wait for your pending ${getPaidPlanDefinition(input.pendingOrder.targetPlan).name} checkout (${input.pendingOrder.orderId}) before starting another order.`,
      );
      continue;
    }

    if (input.scheduledPlan !== null) {
      const scheduledName = getPlanDefinition(input.scheduledPlan).name;
      if (input.scheduledPlan === targetPlan) {
        result[targetPlan] = ineligible(
          targetPlan,
          null,
          "already_scheduled",
          `${def.name} is already scheduled to activate at the end of your current period.`,
        );
      } else {
        result[targetPlan] = ineligible(
          targetPlan,
          null,
          "conflicting_scheduled_period",
          `You already have ${scheduledName} scheduled for the next period. Wait until that period activates before purchasing another plan change.`,
        );
      }
      continue;
    }

    let purchaseKind: PurchaseKind;
    let startsImmediately = false;
    let replacesCurrentCredits = false;
    let message: string;

    if (input.activePlan === "free") {
      purchaseKind = "activation";
      startsImmediately = true;
      replacesCurrentCredits = true;
      message = `Activates ${def.name} immediately with ${def.monthlyCredits.toLocaleString("en-US")} monthly credits (replaces Free balance).`;
    } else if (input.activePlan === "pro" && targetPlan === "max") {
      purchaseKind = "upgrade";
      startsImmediately = true;
      replacesCurrentCredits = true;
      message = `Upgrades to ${def.name} immediately at full monthly price with ${def.monthlyCredits.toLocaleString("en-US")} credits (unused credits do not roll over).`;
    } else if (input.activePlan === targetPlan) {
      purchaseKind = "renewal";
      startsImmediately = false;
      replacesCurrentCredits = false;
      message = `Extends ${def.name} for the next monthly period starting when your current period ends.`;
    } else {
      purchaseKind = "scheduled_downgrade";
      startsImmediately = false;
      replacesCurrentCredits = false;
      message = `Schedules ${def.name} to start after your current ${getPlanDefinition(input.activePlan).name} period ends.`;
    }

    result[targetPlan] = {
      targetPlan,
      allowed: true,
      purchaseKind,
      reasonCode: "eligible",
      message,
      priceIdr: def.monthlyPriceIdr,
      monthlyCredits: def.monthlyCredits,
      startsImmediately,
      replacesCurrentCredits,
    };
  }

  return result;
}

export class SubscriptionConflictError extends Error {
  readonly code = "SUBSCRIPTION_CONFLICT";
  constructor(message: string) {
    super(message);
    this.name = "SubscriptionConflictError";
  }
}

/**
 * Applies a paid order's entitlement inside a transaction after payment verification.
 * Handles immediate activation/upgrade (preserving reservations on superseded
 * periods), scheduled renewal/downgrade, and expiration-during-checkout fallback.
 */
export async function activatePaidOrderPeriodInTx(
  tx: DbExecutor,
  input: {
    order: PaymentOrderRow;
    now?: Date;
  },
): Promise<BillingPeriodRow> {
  const now = input.now ?? new Date();
  const { order } = input;

  const [existing] = await tx
    .select()
    .from(billingPeriods)
    .where(eq(billingPeriods.paymentOrderId, order.id))
    .limit(1);
  if (existing) {
    return existing;
  }

  const { activePeriod, scheduledPeriod } = await reconcileUserBillingPeriodsInTx(
    tx,
    order.userId,
    now,
  );

  const shouldActivateImmediately =
    activePeriod.plan === "free" ||
    order.purchaseKind === "activation" ||
    order.purchaseKind === "upgrade" ||
    (activePeriod.plan === "pro" && order.targetPlan === "max");

  const snapshot = {
    priceIdr: order.amountIdr,
    allocatedCredits: order.creditsSnapshot,
    concurrentJobsLimit: order.concurrentJobsSnapshot,
    maxPagesPerCrawl: order.maxPagesSnapshot,
  };

  if (shouldActivateImmediately) {
    await tx
      .update(billingPeriods)
      .set({ status: "superseded", updatedAt: now })
      .where(eq(billingPeriods.id, activePeriod.id));

    return insertBillingPeriodInTx(tx, {
      userId: order.userId,
      plan: order.targetPlan,
      status: "active",
      periodStart: now,
      periodEnd: addCalendarMonthsUtc(now, 1),
      anchorDay: now.getUTCDate(),
      operationIdempotencyKey: `payment_order:${order.id}`,
      paymentOrderId: order.id,
      snapshot,
      now,
    });
  }

  if (scheduledPeriod) {
    throw new SubscriptionConflictError(
      `User already has scheduled period ${scheduledPeriod.id} while activating order ${order.orderId}.`,
    );
  }

  const nextStart = activePeriod.periodEnd;
  const nextEnd = addCalendarMonthsUtc(nextStart, 1, activePeriod.anchorDay);

  return insertBillingPeriodInTx(tx, {
    userId: order.userId,
    plan: order.targetPlan,
    status: "scheduled",
    periodStart: nextStart,
    periodEnd: nextEnd,
    anchorDay: activePeriod.anchorDay,
    operationIdempotencyKey: `payment_order:${order.id}`,
    paymentOrderId: order.id,
    snapshot,
    now,
  });
}

export async function readBillingAccountSummary(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<BillingAccountSummary> {
  return db.transaction(async (tx) => {
    const { activePeriod, scheduledPeriod } = await reconcileUserBillingPeriodsInTx(
      tx,
      userId,
      now,
    );

    const [activeJobsRow] = await tx
      .select({ total: count() })
      .from(scrapes)
      .where(
        and(
          eq(scrapes.userId, userId),
          isNull(scrapes.deletedAt),
          inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES]),
        ),
      );

    const [pendingOrder] = await tx
      .select({
        orderId: paymentOrders.orderId,
        targetPlan: paymentOrders.targetPlan,
        purchaseKind: paymentOrders.purchaseKind,
      })
      .from(paymentOrders)
      .where(
        and(
          eq(paymentOrders.userId, userId),
          inArray(paymentOrders.status, ["creating_payment", "pending"]),
        ),
      )
      .limit(1);

    const [previousPeriod] =
      activePeriod.plan === "free"
        ? await tx
            .select({ plan: billingPeriods.plan, periodEnd: billingPeriods.periodEnd })
            .from(billingPeriods)
            .where(and(eq(billingPeriods.userId, userId), eq(billingPeriods.status, "expired")))
            .orderBy(desc(billingPeriods.periodEnd), desc(billingPeriods.id))
            .limit(1)
        : [];
    const eligibility = resolvePlanEligibility({
      activePlan: activePeriod.plan,
      scheduledPlan: scheduledPeriod ? scheduledPeriod.plan : null,
      pendingOrder: pendingOrder ?? null,
    });

    return {
      currentPlan: activePeriod.plan,
      planCatalog: getPlanDefinition(activePeriod.plan),
      activePeriod: toBillingPeriodSummary(activePeriod),
      scheduledPeriod: scheduledPeriod ? toBillingPeriodSummary(scheduledPeriod) : null,
      activeJobsCount: Number(activeJobsRow?.total ?? 0),
      pendingCheckoutOrderId: pendingOrder?.orderId ?? null,
      previousPaidPeriod:
        previousPeriod && previousPeriod.plan !== "free"
          ? {
              planName: getPlanDefinition(previousPeriod.plan).name,
              periodEnd: previousPeriod.periodEnd.toISOString(),
            }
          : null,
      eligibility,
    };
  });
}

export function assertEligiblePurchase(
  eligibility: Record<PaidPlanId, PlanActionEligibility>,
  targetPlan: PaidPlanId,
): PlanActionEligibility {
  const entry = eligibility[targetPlan];
  if (!entry.allowed || !entry.purchaseKind) {
    throw new ExtractionError("INVALID_REQUEST", entry.message);
  }
  return entry;
}
