import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { paymentOrders } from "~/db/schema";
import type { PaymentOrderSummary } from "~/features/billing/types";
import type { MidtransConfig } from "~/features/payments/config";
import { toPaymentOrderSummary } from "~/features/payments/services/checkout";
import {
  applyProviderPaymentEvent,
  type PaymentEventSource,
  type PaymentOutcomeRecorder,
} from "~/features/payments/services/events";
import type { MidtransClient } from "~/features/payments/services/midtrans-api";
import { PaymentError } from "~/features/payments/types";

export interface SyncPaymentOrderInput {
  db: Database;
  orderId: string;
  userId?: string;
  source: Exclude<PaymentEventSource, "webhook">;
  midtransConfig: MidtransConfig;
  midtransClient: MidtransClient;
  now?: Date;
  /** Committed together with any status change this verification makes. */
  record?: PaymentOutcomeRecorder;
}

/**
 * Verifies a single order directly against Midtrans Core API and applies any
 * authoritative status change idempotently. Enforces `userId` ownership when supplied.
 */
export async function syncPaymentOrderStatus(
  input: SyncPaymentOrderInput,
): Promise<PaymentOrderSummary> {
  const now = input.now ?? new Date();
  const whereClause = input.userId
    ? and(eq(paymentOrders.orderId, input.orderId), eq(paymentOrders.userId, input.userId))
    : eq(paymentOrders.orderId, input.orderId);

  const [order] = await input.db.select().from(paymentOrders).where(whereClause).limit(1);
  if (!order) {
    throw new PaymentError("ORDER_NOT_FOUND", 404, "Payment order was not found.");
  }

  const recordUnchanged = async (): Promise<PaymentOrderSummary> => {
    const summary = toPaymentOrderSummary(order, now);
    await input.record?.(input.db, { before: order, after: summary });
    return summary;
  };

  if (
    order.status === "paid" ||
    order.status === "failed" ||
    order.status === "cancelled" ||
    order.status === "expired" ||
    order.status === "refunded" ||
    order.status === "chargeback"
  ) {
    if (order.status !== "paid" && order.status !== "expired") {
      return recordUnchanged();
    }
    if (!input.midtransConfig.configured || order.status === "expired") {
      return recordUnchanged();
    }
    if (input.source === "status_sync") {
      return recordUnchanged();
    }
  }

  if (!input.midtransConfig.configured) {
    throw new PaymentError("PAYMENT_UNAVAILABLE", 503, "Midtrans verification is not configured.");
  }

  const lookup = await input.midtransClient.getTransactionStatus(order.orderId);
  if (lookup.kind === "not_started") {
    if (order.expiresAt && order.expiresAt.getTime() <= now.getTime()) {
      return input.db.transaction(async (tx) => {
        const [expired] = await tx
          .update(paymentOrders)
          .set({ status: "expired", updatedAt: now })
          .where(
            and(
              eq(paymentOrders.id, order.id),
              inArray(paymentOrders.status, ["creating_payment", "pending"]),
            ),
          )
          .returning();
        const summary = toPaymentOrderSummary(expired ?? order, now);
        await input.record?.(tx, { before: order, after: summary });
        return summary;
      });
    }
    return recordUnchanged();
  }

  const applied = await applyProviderPaymentEvent(input.db, {
    midtransConfig: input.midtransConfig,
    now,
    record: input.record,
    event: {
      source: input.source,
      orderId: lookup.status.order_id,
      statusCode: lookup.status.status_code,
      grossAmountRaw: lookup.status.gross_amount,
      transactionStatus: lookup.status.transaction_status,
      transactionId: lookup.status.transaction_id,
      paymentType: lookup.status.payment_type,
      fraudStatus: lookup.status.fraud_status,
      currency: lookup.status.currency,
      settlementTime: lookup.status.settlement_time,
    },
  });

  return applied.order;
}

/**
 * Worker-safe reconciliation sweep for stuck `creating_payment` rows and stale
 * `pending` Snap orders. Does not run provider queries when Midtrans is unconfigured.
 */
export async function reconcilePendingPayments(
  db: Database,
  input: {
    midtransConfig: MidtransConfig;
    midtransClient: MidtransClient;
    now?: Date;
    limit?: number;
  },
): Promise<{ checked: number; expiredStuck: number }> {
  const now = input.now ?? new Date();
  const limit = Math.min(Math.max(1, input.limit ?? 20), 50);

  // Release crashed creating_payment checkouts older than 5 minutes so users
  // are never locked out permanently by a transient web-process crash.
  const stuckCutoff = new Date(now.getTime() - 5 * 60_000);
  const stuckRows = await db
    .update(paymentOrders)
    .set({
      status: "failed",
      reconciliationNote: "Checkout session did not initialize before timeout.",
      updatedAt: now,
    })
    .where(
      and(eq(paymentOrders.status, "creating_payment"), lte(paymentOrders.createdAt, stuckCutoff)),
    )
    .returning({ id: paymentOrders.id });

  if (!input.midtransConfig.configured) {
    return { checked: 0, expiredStuck: stuckRows.length };
  }

  const pendingAgeCutoff = new Date(now.getTime() - 60_000);
  const pending = await db
    .select({ orderId: paymentOrders.orderId })
    .from(paymentOrders)
    .where(and(eq(paymentOrders.status, "pending"), lte(paymentOrders.updatedAt, pendingAgeCutoff)))
    .orderBy(asc(paymentOrders.updatedAt))
    .limit(limit);

  let checked = 0;
  for (const row of pending) {
    await syncPaymentOrderStatus({
      db,
      orderId: row.orderId,
      source: "worker_reconcile",
      midtransConfig: input.midtransConfig,
      midtransClient: input.midtransClient,
      now,
    }).catch(() => undefined);
    checked += 1;
  }

  return { checked, expiredStuck: stuckRows.length };
}
