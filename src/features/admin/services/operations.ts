import { and, count, desc, eq, ilike, isNull, or, type SQL, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  adminAuditLogs,
  type InsertAdminAuditLogRow,
  paymentOrders,
  scrapes,
  users,
} from "~/db/schema";
import { ADMIN_PAGE_SIZE } from "~/features/admin/components/admin-shell-context";
import { redactSourceUrl, toAdminPaymentOrder } from "~/features/admin/services/redaction";
import type {
  AdminJobsFilter,
  AdminPage,
  AdminPaymentOrderItem,
  AdminPaymentsFilter,
  AdminScrapeJobItem,
} from "~/features/admin/types";
import { billingPageBounds, billingPageRequestSchema } from "~/features/billing/pagination";
import type { DbExecutor } from "~/features/billing/services/periods";
import type { MidtransConfig } from "~/features/payments/config";
import { toPaymentOrderSummary } from "~/features/payments/services/checkout";
import type { PaymentOutcomeRecorder } from "~/features/payments/services/events";
import type { MidtransClient } from "~/features/payments/services/midtrans-api";
import { syncPaymentOrderStatus } from "~/features/payments/services/reconcile";
import { ExtractionError } from "~/lib/errors";

function buildPaymentsWhere(filter: AdminPaymentsFilter): SQL | undefined {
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
  return conditions.length > 0 ? and(...conditions) : undefined;
}

async function readPaymentRows(
  executor: DbExecutor,
  where: SQL | undefined,
  limit: number,
  offset: number,
  now: Date,
): Promise<AdminPaymentOrderItem[]> {
  const rows = await executor
    .select({ order: paymentOrders, ownerEmail: users.email })
    .from(paymentOrders)
    .innerJoin(users, eq(paymentOrders.userId, users.id))
    .where(where)
    .orderBy(desc(paymentOrders.createdAt), desc(paymentOrders.id))
    .limit(limit)
    .offset(offset);

  return rows.map((row) => ({
    ...toAdminPaymentOrder(toPaymentOrderSummary(row.order, now)),
    userId: row.order.userId,
    ownerEmail: row.ownerEmail,
    reconciliationNote: row.order.reconciliationNote,
  }));
}

async function countPayments(executor: DbExecutor, where?: SQL): Promise<number> {
  const [row] = await executor
    .select({ total: count() })
    .from(paymentOrders)
    .innerJoin(users, eq(paymentOrders.userId, users.id))
    .where(where);
  return Number(row?.total ?? 0);
}

export async function listAdminPayments(
  db: Database,
  filter: AdminPaymentsFilter = {},
  options: { limit?: number; offset?: number; now?: Date } = {},
): Promise<AdminPaymentOrderItem[]> {
  const limit = Math.min(Math.max(1, options.limit ?? 30), 100);
  const offset = Math.max(0, options.offset ?? 0);
  const now = options.now ?? new Date();
  return readPaymentRows(db, buildPaymentsWhere(filter), limit, offset, now);
}

export async function readAdminPaymentsPage(
  db: Database,
  filter: AdminPaymentsFilter = {},
  now: Date = new Date(),
): Promise<AdminPage<AdminPaymentOrderItem>> {
  const request = billingPageRequestSchema.parse({
    page: filter.page ?? 1,
    pageSize: filter.pageSize ?? ADMIN_PAGE_SIZE,
  });
  const where = buildPaymentsWhere(filter);

  return db.transaction(
    async (tx) => {
      const [total, allTotal] = await Promise.all([
        countPayments(tx, where),
        where ? countPayments(tx) : Promise.resolve<number | null>(null),
      ]);
      const { offset, ...metadata } = billingPageBounds(total, request);
      const items = await readPaymentRows(tx, where, metadata.pageSize, offset, now);
      return { ...metadata, hasAny: (allTotal ?? total) > 0, items };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

function buildJobsConditions(filter: AdminJobsFilter): {
  where: SQL | undefined;
  filtered: boolean;
} {
  const conditions: SQL[] = [isNull(scrapes.deletedAt)];
  let filtered = false;
  if (filter.mode) {
    conditions.push(eq(scrapes.mode, filter.mode));
    filtered = true;
  }
  if (filter.status) {
    conditions.push(eq(scrapes.status, filter.status));
    filtered = true;
  }
  const q = filter.search?.trim();
  if (q) {
    filtered = true;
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
  return { where: and(...conditions), filtered };
}

async function readJobRows(
  executor: DbExecutor,
  where: SQL | undefined,
  limit: number,
  offset: number,
): Promise<AdminScrapeJobItem[]> {
  const rows = await executor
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
    .where(where)
    .orderBy(desc(scrapes.createdAt), desc(scrapes.id))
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

async function countJobs(executor: DbExecutor, where: SQL | undefined): Promise<number> {
  const [row] = await executor
    .select({ total: count() })
    .from(scrapes)
    .innerJoin(users, eq(scrapes.userId, users.id))
    .where(where);
  return Number(row?.total ?? 0);
}

export async function listAdminJobs(
  db: Database,
  filter: AdminJobsFilter = {},
  options: { limit?: number; offset?: number } = {},
): Promise<AdminScrapeJobItem[]> {
  const limit = Math.min(Math.max(1, options.limit ?? 40), 100);
  const offset = Math.max(0, options.offset ?? 0);
  return readJobRows(db, buildJobsConditions(filter).where, limit, offset);
}

export async function readAdminJobsPage(
  db: Database,
  filter: AdminJobsFilter = {},
): Promise<AdminPage<AdminScrapeJobItem>> {
  const request = billingPageRequestSchema.parse({
    page: filter.page ?? 1,
    pageSize: filter.pageSize ?? ADMIN_PAGE_SIZE,
  });
  const { where, filtered } = buildJobsConditions(filter);

  return db.transaction(
    async (tx) => {
      const [total, allTotal] = await Promise.all([
        countJobs(tx, where),
        filtered ? countJobs(tx, isNull(scrapes.deletedAt)) : Promise.resolve<number | null>(null),
      ]);
      const { offset, ...metadata } = billingPageBounds(total, request);
      const items = await readJobRows(tx, where, metadata.pageSize, offset);
      return { ...metadata, hasAny: (allTotal ?? total) > 0, items };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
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
