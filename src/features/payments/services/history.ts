import { and, count, desc, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type PaymentOrderRow, paymentOrders } from "~/db/schema";
import {
  type BillingPage,
  type BillingPageRequest,
  billingPageBounds,
  billingPageRequestSchema,
} from "~/features/billing/pagination";
import type { BillingPaymentOrder } from "~/features/billing/types";
import { toPaymentOrderSummary } from "./checkout";

function toHistoryOrder(row: PaymentOrderRow): BillingPaymentOrder {
  const {
    providerTransactionId: _transactionId,
    providerPaymentType: _paymentType,
    ...summary
  } = toPaymentOrderSummary(row);
  return summary;
}

export async function readPaymentHistoryPage(
  db: Database,
  userId: string,
  input: BillingPageRequest,
): Promise<BillingPage<BillingPaymentOrder>> {
  const request = billingPageRequestSchema.parse(input);
  return db.transaction(
    async (tx) => {
      const where = eq(paymentOrders.userId, userId);
      const [row] = await tx.select({ total: count() }).from(paymentOrders).where(where);
      const { offset, ...metadata } = billingPageBounds(row?.total ?? 0, request);
      const rows = await tx
        .select()
        .from(paymentOrders)
        .where(where)
        .orderBy(desc(paymentOrders.createdAt), desc(paymentOrders.id))
        .limit(metadata.pageSize)
        .offset(offset);
      return { ...metadata, items: rows.map((order) => toHistoryOrder(order)) };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function readOwnedPaymentOrder(
  db: Database,
  userId: string,
  orderId: string,
): Promise<BillingPaymentOrder | null> {
  const [row] = await db
    .select()
    .from(paymentOrders)
    .where(and(eq(paymentOrders.userId, userId), eq(paymentOrders.orderId, orderId)))
    .limit(1);
  return row ? toHistoryOrder(row) : null;
}
