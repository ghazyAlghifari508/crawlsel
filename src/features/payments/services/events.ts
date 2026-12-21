import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type InsertPaymentEventRow,
  type PaymentOrderRow,
  paymentEvents,
  paymentOrders,
} from "~/db/schema";
import {
  activatePaidOrderPeriodInTx,
  SubscriptionConflictError,
} from "~/features/billing/services/subscriptions";
import type { PaymentOrderSummary } from "~/features/billing/types";
import type { MidtransConfig } from "~/features/payments/config";
import { toPaymentOrderSummary } from "~/features/payments/services/checkout";
import { verifyMidtransSignature } from "~/features/payments/services/midtrans-api";
import { PaymentError } from "~/features/payments/types";

export type PaymentEventSource = "webhook" | "status_sync" | "worker_reconcile" | "admin_reconcile";

export interface NormalizedProviderEventInput {
  source: PaymentEventSource;
  orderId: string;
  statusCode: string;
  grossAmountRaw: string;
  transactionStatus: string;
  transactionId?: string;
  paymentType?: string;
  fraudStatus?: string;
  currency?: string;
  signatureKey?: string;
  settlementTime?: string;
}

export interface ApplyPaymentEventResult {
  outcome: "applied" | "duplicate" | "ignored_out_of_order" | "reversal_flagged" | "rejected";
  order: PaymentOrderSummary;
  reason?: string;
}

type MappedStatus =
  { kind: "mapped"; status: PaymentOrderRow["status"]; isChallenge: boolean } | { kind: "unknown" };

function mapMidtransStatus(transactionStatus: string, fraudStatus?: string): MappedStatus {
  const txStatus = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (txStatus === "settlement") {
    if (fraud === "deny") return { kind: "mapped", status: "failed", isChallenge: false };
    if (fraud === "challenge") return { kind: "mapped", status: "pending", isChallenge: true };
    return { kind: "mapped", status: "paid", isChallenge: false };
  }
  if (txStatus === "capture") {
    if (fraud === "accept") return { kind: "mapped", status: "paid", isChallenge: false };
    if (fraud === "deny") return { kind: "mapped", status: "failed", isChallenge: false };
    if (fraud === "challenge") return { kind: "mapped", status: "pending", isChallenge: true };
    return { kind: "mapped", status: "pending", isChallenge: false };
  }
  if (txStatus === "pending") return { kind: "mapped", status: "pending", isChallenge: false };
  if (txStatus === "deny" || txStatus === "failure") {
    return { kind: "mapped", status: "failed", isChallenge: false };
  }
  if (txStatus === "cancel") return { kind: "mapped", status: "cancelled", isChallenge: false };
  if (txStatus === "expire") return { kind: "mapped", status: "expired", isChallenge: false };
  if (txStatus === "refund" || txStatus === "partial_refund") {
    return { kind: "mapped", status: "refunded", isChallenge: false };
  }
  if (txStatus === "chargeback" || txStatus === "partial_chargeback") {
    return { kind: "mapped", status: "chargeback", isChallenge: false };
  }
  return { kind: "unknown" };
}

function isMatchingGrossAmount(grossAmountRaw: string, expectedIdr: number): boolean {
  const trimmed = grossAmountRaw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return false;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && Math.abs(parsed - expectedIdr) < 0.001;
}

function parseProviderTimestamp(raw: string | undefined, fallback: Date): Date {
  if (!raw) return fallback;
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const withZone = /Z|[+-]\d{2}:?\d{2}$/i.test(normalized) ? normalized : `${normalized}+07:00`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? new Date(ms) : fallback;
}

/**
 * Authoritative verified payment state machine shared by Midtrans webhooks,
 * status sync, worker reconciliation, and admin reconciliation.
 */
export async function applyProviderPaymentEvent(
  db: Database,
  input: {
    event: NormalizedProviderEventInput;
    midtransConfig: MidtransConfig;
    now?: Date;
  },
): Promise<ApplyPaymentEventResult> {
  const now = input.now ?? new Date();
  const { event, midtransConfig } = input;

  if (!midtransConfig.configured) {
    throw new PaymentError("PAYMENT_UNAVAILABLE", 503, "Payments are not configured.");
  }

  let signatureVerified = false;
  if (event.source === "webhook") {
    signatureVerified = verifyMidtransSignature({
      orderId: event.orderId,
      statusCode: event.statusCode,
      grossAmountRaw: event.grossAmountRaw,
      signatureKey: event.signatureKey ?? "",
      serverKey: midtransConfig.serverKey,
    });
    if (!signatureVerified) {
      throw new PaymentError("INVALID_SIGNATURE", 401, "Invalid Midtrans webhook signature.");
    }
  } else {
    // Verified over authenticated Core API call from our server.
    signatureVerified = true;
  }

  const digestSource = [
    event.source,
    event.orderId,
    event.transactionId ?? "",
    event.transactionStatus,
    event.fraudStatus ?? "",
    event.statusCode,
    event.grossAmountRaw,
  ].join("|");
  const payloadDigest = createHash("sha256").update(digestSource).digest("hex");
  const dedupeKey = `${event.source}:${payloadDigest.slice(0, 40)}`;

  return db.transaction(async (tx): Promise<ApplyPaymentEventResult> => {
    const [order] = await tx
      .select()
      .from(paymentOrders)
      .where(eq(paymentOrders.orderId, event.orderId))
      .for("update")
      .limit(1);

    if (!order) {
      throw new PaymentError("ORDER_NOT_FOUND", 404, "Payment order was not found.");
    }

    const [existingEvent] = await tx
      .select({ id: paymentEvents.id })
      .from(paymentEvents)
      .where(eq(paymentEvents.dedupeKey, dedupeKey))
      .limit(1);
    if (existingEvent) {
      return { outcome: "duplicate", order: toPaymentOrderSummary(order, now) };
    }

    const recordEvent = async (
      outcome: InsertPaymentEventRow["outcome"],
      note?: string,
    ): Promise<void> => {
      await tx
        .insert(paymentEvents)
        .values({
          paymentOrderId: order.id,
          orderId: order.orderId,
          dedupeKey,
          source: event.source,
          providerTransactionId: event.transactionId ?? null,
          providerStatus: event.transactionStatus,
          fraudStatus: event.fraudStatus ?? null,
          statusCode: event.statusCode,
          grossAmountRaw: event.grossAmountRaw,
          signatureVerified,
          outcome,
          payloadDigest,
          safeSummary: {
            source: event.source,
            transactionStatus: event.transactionStatus,
            fraudStatus: event.fraudStatus ?? null,
            paymentType: event.paymentType ?? null,
            ...(note ? { note } : {}),
          },
        } satisfies InsertPaymentEventRow)
        .onConflictDoNothing({ target: paymentEvents.dedupeKey });
    };

    const currencyValid = !event.currency || event.currency.toUpperCase() === order.currency;
    if (!currencyValid || !isMatchingGrossAmount(event.grossAmountRaw, order.amountIdr)) {
      const reason = !currencyValid
        ? `Provider currency mismatch (${event.currency}).`
        : `Provider gross amount mismatch (${event.grossAmountRaw} != ${order.amountIdr}).`;
      const [flagged] = await tx
        .update(paymentOrders)
        .set({
          reconciliationStatus: "pending_review",
          reconciliationNote: reason,
          updatedAt: now,
        })
        .where(eq(paymentOrders.id, order.id))
        .returning();
      await recordEvent("rejected", reason);
      return {
        outcome: "rejected",
        reason,
        order: toPaymentOrderSummary(flagged ?? order, now),
      };
    }

    const mapped = mapMidtransStatus(event.transactionStatus, event.fraudStatus);
    if (mapped.kind === "unknown") {
      const reason = `Unrecognized provider transaction status (${event.transactionStatus}).`;
      await recordEvent("rejected", reason);
      return { outcome: "rejected", reason, order: toPaymentOrderSummary(order, now) };
    }

    const nextStatus = mapped.status;

    if (order.status === "refunded" || order.status === "chargeback") {
      await recordEvent("ignored_out_of_order", `Order already terminal (${order.status}).`);
      return { outcome: "ignored_out_of_order", order: toPaymentOrderSummary(order, now) };
    }

    if (order.status === "paid") {
      if (nextStatus === "refunded" || nextStatus === "chargeback") {
        const note = `Provider reported ${event.transactionStatus}; credits remain non-negative pending manual reconciliation.`;
        const [reversed] = await tx
          .update(paymentOrders)
          .set({
            status: nextStatus,
            reconciliationStatus: "pending_review",
            reconciliationNote: note,
            providerTransactionId: event.transactionId ?? order.providerTransactionId,
            providerPaymentType: event.paymentType ?? order.providerPaymentType,
            providerTransactionStatus: event.transactionStatus,
            providerFraudStatus: event.fraudStatus ?? order.providerFraudStatus,
            providerStatusCode: event.statusCode,
            updatedAt: now,
          })
          .where(eq(paymentOrders.id, order.id))
          .returning();
        await recordEvent("reversal_flagged", note);
        return {
          outcome: "reversal_flagged",
          order: toPaymentOrderSummary(reversed ?? order, now),
        };
      }

      if (nextStatus === "paid") {
        await recordEvent("duplicate");
        return { outcome: "duplicate", order: toPaymentOrderSummary(order, now) };
      }

      await recordEvent("ignored_out_of_order", `Ignored ${nextStatus} after paid.`);
      return { outcome: "ignored_out_of_order", order: toPaymentOrderSummary(order, now) };
    }

    const isAlreadyClosedUnpaid =
      order.status === "failed" || order.status === "cancelled" || order.status === "expired";
    if (isAlreadyClosedUnpaid && nextStatus !== "paid") {
      const outcome = order.status === nextStatus ? "duplicate" : "ignored_out_of_order";
      await recordEvent(outcome);
      return { outcome, order: toPaymentOrderSummary(order, now) };
    }

    if (order.status === "pending" && nextStatus === "pending") {
      const reconciliationStatus = mapped.isChallenge
        ? "pending_review"
        : order.reconciliationStatus;
      const reconciliationNote = mapped.isChallenge
        ? "Payment flagged with fraud challenge; awaiting provider verification."
        : order.reconciliationNote;
      const [refreshed] = await tx
        .update(paymentOrders)
        .set({
          providerTransactionId: event.transactionId ?? order.providerTransactionId,
          providerPaymentType: event.paymentType ?? order.providerPaymentType,
          providerTransactionStatus: event.transactionStatus,
          providerFraudStatus: event.fraudStatus ?? order.providerFraudStatus,
          providerStatusCode: event.statusCode,
          reconciliationStatus,
          reconciliationNote,
          updatedAt: now,
        })
        .where(eq(paymentOrders.id, order.id))
        .returning();
      await recordEvent("duplicate");
      return { outcome: "duplicate", order: toPaymentOrderSummary(refreshed ?? order, now) };
    }

    const paidAt =
      nextStatus === "paid" ? parseProviderTimestamp(event.settlementTime, now) : order.paidAt;

    const [updatedOrder] = await tx
      .update(paymentOrders)
      .set({
        status: nextStatus,
        paidAt,
        providerTransactionId: event.transactionId ?? order.providerTransactionId,
        providerPaymentType: event.paymentType ?? order.providerPaymentType,
        providerTransactionStatus: event.transactionStatus,
        providerFraudStatus: event.fraudStatus ?? order.providerFraudStatus,
        providerStatusCode: event.statusCode,
        ...(mapped.isChallenge
          ? {
              reconciliationStatus: "pending_review" as const,
              reconciliationNote:
                "Payment flagged with fraud challenge; awaiting provider verification.",
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(paymentOrders.id, order.id))
      .returning();

    if (!updatedOrder) {
      throw new PaymentError("STORAGE_FAILED", 500, "Could not update payment order state.");
    }

    let finalOrder = updatedOrder;
    if (nextStatus === "paid" && !updatedOrder.activatedPeriodId) {
      try {
        const period = await activatePaidOrderPeriodInTx(tx, {
          order: updatedOrder,
          now: paidAt ?? now,
        });
        const [linked] = await tx
          .update(paymentOrders)
          .set({ activatedPeriodId: period.id, updatedAt: now })
          .where(eq(paymentOrders.id, updatedOrder.id))
          .returning();
        if (linked) finalOrder = linked;
      } catch (error) {
        if (error instanceof SubscriptionConflictError) {
          const [flagged] = await tx
            .update(paymentOrders)
            .set({
              reconciliationStatus: "pending_review",
              reconciliationNote: error.message,
              updatedAt: now,
            })
            .where(eq(paymentOrders.id, updatedOrder.id))
            .returning();
          if (flagged) finalOrder = flagged;
        } else {
          throw error;
        }
      }
    }

    await recordEvent("applied");
    return { outcome: "applied", order: toPaymentOrderSummary(finalOrder, now) };
  });
}
