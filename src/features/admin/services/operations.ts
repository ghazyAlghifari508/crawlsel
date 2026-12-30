import { and, desc, eq, ilike, isNull, or, type SQL, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  adminAuditLogs,
  type InsertAdminAuditLogRow,
  paymentOrders,
  scrapes,
  users,
} from "~/db/schema";
import { redactSourceUrl, toAdminPaymentOrder } from "~/features/admin/services/redaction";
import type {
  AdminJobsFilter,
  AdminPaymentOrderItem,
  AdminPaymentsFilter,
  AdminScrapeJobItem,
} from "~/features/admin/types";
import type { MidtransConfig } from "~/features/payments/config";
import { toPaymentOrderSummary } from "~/features/payments/services/checkout";
import type { PaymentOutcomeRecorder } from "~/features/payments/services/events";
import type { MidtransClient } from "~/features/payments/services/midtrans-api";
import { syncPaymentOrderStatus } from "~/features/payments/services/reconcile";
import { ExtractionError } from "~/lib/errors";

export async function listAdminPayments(
  db: Database,
  filter: AdminPaymentsFilter = {},
  options: { limit?: number; offset?: number; now?: Date } = {},
): Promise<AdminPaymentOrderItem[]> {
  const limit = Math.min(Math.max(1, options.limit ?? 30), 100);
  const offset = Math.max(0, options.offset ?? 0);
  const now = options.now ?? new Date();
  const conditions: SQL[] = [];
  if (filter.status) conditions.push(eq(paymentOrders.status, filter.status));
  if (filter.reconciliation) {
    conditions.push(eq(paymentOrders.reconciliationStatus, filter.reconciliation));
  }
  const q = filter.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    const matched = or(ilike(paymentOrders.orderId, pattern), ilike(users.email, pattern));
    if (matched) conditions.push(matched);
  }

  const rows = await db
    .select({
      order: paymentOrders,
      ownerEmail: users.email,
    })
    .from(paymentOrders)
    .innerJoin(users, eq(paymentOrders.userId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(paymentOrders.createdAt))
    .limit(limit)
    .offset(offset);

  return rows.map((row) => ({
    ...toAdminPaymentOrder(toPaymentOrderSummary(row.order, now)),
    userId: row.order.userId,
    ownerEmail: row.ownerEmail,
    reconciliationNote: row.order.reconciliationNote,
  }));
}

export async function listAdminJobs(
  db: Database,
  filter: AdminJobsFilter = {},
  options: { limit?: number; offset?: number } = {},
): Promise<AdminScrapeJobItem[]> {
  const limit = Math.min(Math.max(1, options.limit ?? 40), 100);
  const offset = Math.max(0, options.offset ?? 0);
  const conditions: SQL[] = [isNull(scrapes.deletedAt)];
  if (filter.mode) conditions.push(eq(scrapes.mode, filter.mode));
  if (filter.status) conditions.push(eq(scrapes.status, filter.status));
  const q = filter.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    // Search only what is shown, so a hidden query value cannot be probed.
    const visibleUrl = sql`split_part(split_part(${scrapes.sourceUrl}, '#', 1), '?', 1)`;
    const matched = or(
      ilike(scrapes.domain, pattern),
      ilike(visibleUrl, pattern),
      ilike(users.email, pattern),
    );
    if (matched) conditions.push(matched);
  }

  const rows = await db
    .select({
      id: scrapes.id,
      userId: scrapes.userId,
      ownerEmail: users.email,
      sourceUrl: scrapes.sourceUrl,
      domain: scrapes.domain,
      mode: scrapes.mode,
      status: scrapes.status,
      metadata: scrapes.metadata,
      createdAt: scrapes.createdAt,
      updatedAt: scrapes.updatedAt,
    })
    .from(scrapes)
    .innerJoin(users, eq(scrapes.userId, users.id))
    .where(and(...conditions))
    .orderBy(desc(scrapes.createdAt))
    .limit(limit)
    .offset(offset);

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    ownerEmail: row.ownerEmail,
    sourceUrl: redactSourceUrl(row.sourceUrl),
    domain: row.domain,
    mode: row.mode,
    status: row.status,
    errorDetail: row.metadata.errorDetail ? String(row.metadata.errorDetail) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function adminReconcilePaymentOrder(input: {
  db: Database;
  adminUserId: string;
  adminEmail: string;
  orderId: string;
  action: "sync_provider" | "resolve_review";
  reason: string;
  midtransConfig: MidtransConfig;
  midtransClient: MidtransClient;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const actor = {
    actorUserId: input.adminUserId,
    actorEmail: input.adminEmail,
    reason: input.reason,
  };

  if (input.action === "sync_provider") {
    // Written by the payment engine inside the transaction that changes the order.
    const record: PaymentOutcomeRecorder = async (executor, { before, after }) => {
      await executor.insert(adminAuditLogs).values({
        ...actor,
        targetUserId: before.userId,
        action: "payment_reconcile",
        metadata: {
          orderId: before.orderId,
          previousStatus: before.status,
          previousReconciliationStatus: before.reconciliationStatus,
          resultStatus: after.status,
          resultReconciliationStatus: after.reconciliationStatus,
        },
      } satisfies InsertAdminAuditLogRow);
    };
    const order = await syncPaymentOrderStatus({
      db: input.db,
      orderId: input.orderId,
      source: "admin_reconcile",
      midtransConfig: input.midtransConfig,
      midtransClient: input.midtransClient,
      now,
      record,
    });
    return toAdminPaymentOrder(order);
  }

  return input.db.transaction(async (tx) => {
    const [orderRow] = await tx
      .select()
      .from(paymentOrders)
      .where(eq(paymentOrders.orderId, input.orderId))
      .for("update")
      .limit(1);
    if (!orderRow) {
      throw new ExtractionError("INVALID_REQUEST", "Payment order not found.");
    }
    if (orderRow.reconciliationStatus !== "pending_review") {
      throw new ExtractionError("INVALID_REQUEST", "This payment order is not awaiting review.");
    }
    const [updated] = await tx
      .update(paymentOrders)
      .set({
        reconciliationStatus: "resolved",
        reconciliationNote: input.reason,
        updatedAt: now,
      })
      .where(eq(paymentOrders.id, orderRow.id))
      .returning();

    await tx.insert(adminAuditLogs).values({
      ...actor,
      targetUserId: orderRow.userId,
      action: "reconciliation_resolve",
      metadata: {
        orderId: orderRow.orderId,
        previousReconciliationStatus: orderRow.reconciliationStatus,
        previousReconciliationNote: orderRow.reconciliationNote,
      },
    } satisfies InsertAdminAuditLogRow);

    return toAdminPaymentOrder(toPaymentOrderSummary(updated ?? orderRow, now));
  });
}
