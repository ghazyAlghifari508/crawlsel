import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type InsertPaymentOrderRow,
  type PaymentOrderRow,
  paymentOrders,
  users,
} from "~/db/schema";
import { getPaidPlanDefinition, type PaidPlanId } from "~/features/billing/catalog";
import { reconcileUserBillingPeriodsInTx } from "~/features/billing/services/periods";
import {
  assertEligiblePurchase,
  resolvePlanEligibility,
} from "~/features/billing/services/subscriptions";
import type { PaymentOrderSummary, PurchaseKind } from "~/features/billing/types";
import type { MidtransConfig } from "~/features/payments/config";
import type { MidtransClient } from "~/features/payments/services/midtrans-api";
import { PaymentError } from "~/features/payments/types";
import { checkRateLimit } from "~/lib/rate-limit";

export function toPaymentOrderSummary(
  row: PaymentOrderRow,
  now: Date = new Date(),
): PaymentOrderSummary {
  const notExpired = !row.expiresAt || row.expiresAt.getTime() > now.getTime();
  const canReopen =
    row.status === "pending" && notExpired && Boolean(row.snapToken || row.redirectUrl);

  return {
    id: row.id,
    orderId: row.orderId,
    targetPlan: row.targetPlan,
    purchaseKind: row.purchaseKind,
    amountIdr: row.amountIdr,
    currency: row.currency,
    status: row.status,
    reconciliationStatus: row.reconciliationStatus,
    providerTransactionId: row.providerTransactionId,
    providerPaymentType: row.providerPaymentType,
    canReopen,
    redirectUrl: canReopen ? row.redirectUrl : null,
    snapToken: canReopen ? row.snapToken : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listUserPaymentOrders(
  db: Database,
  userId: string,
  options: { limit?: number; now?: Date } = {},
): Promise<PaymentOrderSummary[]> {
  const limit = Math.min(Math.max(1, options.limit ?? 20), 50);
  const now = options.now ?? new Date();
  const rows = await db
    .select()
    .from(paymentOrders)
    .where(eq(paymentOrders.userId, userId))
    .orderBy(desc(paymentOrders.createdAt), desc(paymentOrders.id))
    .limit(limit);
  return rows.map((row) => toPaymentOrderSummary(row, now));
}

export interface CreatePlanCheckoutInput {
  db: Database;
  userId: string;
  targetPlan: PaidPlanId;
  idempotencyKey?: string;
  midtransConfig: MidtransConfig;
  midtransClient: MidtransClient;
  baseUrl: string;
  now?: Date;
}

export interface CreatePlanCheckoutResult {
  order: PaymentOrderSummary;
  reused: boolean;
}

function generateMerchantOrderId(now: Date): string {
  const datePart = now.toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  return `CSL-${datePart}-${suffix}`;
}

function purchaseLabel(targetPlan: PaidPlanId, kind: PurchaseKind): string {
  const name = getPaidPlanDefinition(targetPlan).name;
  if (kind === "upgrade") return `Crawlsel ${name} Monthly (Upgrade)`;
  if (kind === "renewal") return `Crawlsel ${name} Monthly (Renewal)`;
  if (kind === "scheduled_downgrade") return `Crawlsel ${name} Monthly (Scheduled)`;
  return `Crawlsel ${name} Monthly`;
}

/**
 * Initiates or safely reopens a paid plan checkout without holding database
 * locks open across the Midtrans Snap HTTP call.
 */
export async function createPlanCheckout(
  input: CreatePlanCheckoutInput,
): Promise<CreatePlanCheckoutResult> {
  const now = input.now ?? new Date();
  if (!input.midtransConfig.configured) {
    throw new PaymentError(
      "PAYMENT_UNAVAILABLE",
      503,
      "Midtrans checkout is not configured on this server.",
    );
  }

  type PhaseAOutcome =
    | { kind: "reuse"; row: PaymentOrderRow }
    | {
        kind: "created";
        row: PaymentOrderRow;
        customerName: string;
        customerEmail: string;
      };

  let phaseA: PhaseAOutcome;
  try {
    phaseA = await input.db.transaction(async (tx): Promise<PhaseAOutcome> => {
      const [user] = await tx
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, input.userId))
        .for("update")
        .limit(1);
      if (!user) {
        throw new PaymentError("USER_NOT_FOUND", 404, "User account was not found.");
      }

      const rateLimit = await checkRateLimit(tx, input.userId, "api_call", now);
      if (!rateLimit.allowed) {
        throw new PaymentError(
          "RATE_LIMITED",
          429,
          "Too many checkout requests. Try again shortly.",
        );
      }

      if (input.idempotencyKey) {
        const [idemRow] = await tx
          .select()
          .from(paymentOrders)
          .where(
            and(
              eq(paymentOrders.userId, input.userId),
              eq(paymentOrders.idempotencyKey, input.idempotencyKey),
            ),
          )
          .limit(1);
        if (idemRow) {
          if (idemRow.targetPlan !== input.targetPlan) {
            throw new PaymentError(
              "INVALID_IDEMPOTENCY_KEY",
              400,
              "Idempotency key was already used for a different plan.",
            );
          }
          if (
            idemRow.status === "pending" ||
            idemRow.status === "paid" ||
            idemRow.status === "creating_payment"
          ) {
            return { kind: "reuse", row: idemRow };
          }
        }
      }

      const [activeCheckout] = await tx
        .select()
        .from(paymentOrders)
        .where(
          and(
            eq(paymentOrders.userId, input.userId),
            inArray(paymentOrders.status, ["creating_payment", "pending"]),
          ),
        )
        .for("update")
        .limit(1);

      if (activeCheckout) {
        const notExpired =
          !activeCheckout.expiresAt || activeCheckout.expiresAt.getTime() > now.getTime();
        if (
          activeCheckout.status === "pending" &&
          activeCheckout.targetPlan === input.targetPlan &&
          notExpired &&
          (activeCheckout.snapToken || activeCheckout.redirectUrl)
        ) {
          return { kind: "reuse", row: activeCheckout };
        }
        throw new PaymentError(
          "PENDING_CHECKOUT_EXISTS",
          409,
          `Complete or refresh your existing checkout (${activeCheckout.orderId}) before starting a new one.`,
        );
      }

      const { activePeriod, scheduledPeriod } = await reconcileUserBillingPeriodsInTx(
        tx,
        input.userId,
        now,
      );
      const eligibility = resolvePlanEligibility({
        activePlan: activePeriod.plan,
        scheduledPlan: scheduledPeriod ? scheduledPeriod.plan : null,
        pendingOrder: null,
      });
      const choice = assertEligiblePurchase(eligibility, input.targetPlan);
      if (!choice.purchaseKind) {
        throw new PaymentError("INVALID_REQUEST", 400, choice.message);
      }

      const def = getPaidPlanDefinition(input.targetPlan);
      const orderId = generateMerchantOrderId(now);
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const [inserted] = await tx
        .insert(paymentOrders)
        .values({
          orderId,
          userId: input.userId,
          targetPlan: input.targetPlan,
          purchaseKind: choice.purchaseKind,
          amountIdr: def.monthlyPriceIdr,
          currency: "IDR",
          creditsSnapshot: def.monthlyCredits,
          concurrentJobsSnapshot: def.entitlements.concurrentJobs,
          maxPagesSnapshot: def.entitlements.maxPagesPerCrawl,
          status: "creating_payment",
          idempotencyKey: input.idempotencyKey ?? null,
          expiresAt,
        } satisfies InsertPaymentOrderRow)
        .returning();

      if (!inserted) {
        throw new PaymentError("STORAGE_FAILED", 500, "Could not persist checkout order.");
      }

      return {
        kind: "created",
        row: inserted,
        customerName: user.name,
        customerEmail: user.email,
      };
    });
  } catch (error) {
    if (error instanceof PaymentError) throw error;
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      throw new PaymentError(
        "PENDING_CHECKOUT_EXISTS",
        409,
        "Another checkout is already in progress for this account.",
      );
    }
    throw error;
  }

  if (phaseA.kind === "reuse") {
    return { order: toPaymentOrderSummary(phaseA.row, now), reused: true };
  }

  const createdOrder = phaseA.row;
  let snap: { token: string; redirect_url: string };
  try {
    snap = await input.midtransClient.createSnapTransaction({
      orderId: createdOrder.orderId,
      grossAmountIdr: createdOrder.amountIdr,
      itemId: `crawlsel-${createdOrder.targetPlan}-monthly`,
      itemName: purchaseLabel(createdOrder.targetPlan, createdOrder.purchaseKind),
      customerName: phaseA.customerName,
      customerEmail: phaseA.customerEmail,
      finishCallbackUrl: `${input.baseUrl}/account?order=${encodeURIComponent(createdOrder.orderId)}`,
      idempotencyKey: createdOrder.orderId,
    });
  } catch (error) {
    await input.db
      .update(paymentOrders)
      .set({
        status: "failed",
        reconciliationNote:
          error instanceof Error ? error.message.slice(0, 240) : "Snap creation failed",
        updatedAt: new Date(),
      })
      .where(
        and(eq(paymentOrders.id, createdOrder.id), eq(paymentOrders.status, "creating_payment")),
      );
    throw error;
  }

  const updatedAt = new Date();
  const [pendingRow] = await input.db
    .update(paymentOrders)
    .set({
      status: "pending",
      snapToken: snap.token,
      redirectUrl: snap.redirect_url,
      updatedAt,
    })
    .where(and(eq(paymentOrders.id, createdOrder.id), eq(paymentOrders.status, "creating_payment")))
    .returning();

  if (pendingRow) {
    return { order: toPaymentOrderSummary(pendingRow, updatedAt), reused: false };
  }

  const [latest] = await input.db
    .select()
    .from(paymentOrders)
    .where(eq(paymentOrders.id, createdOrder.id))
    .limit(1);
  if (!latest) {
    throw new PaymentError("STORAGE_FAILED", 500, "Checkout order disappeared after creation.");
  }
  return { order: toPaymentOrderSummary(latest, updatedAt), reused: false };
}
