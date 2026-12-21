import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { PAID_PLAN_IDS } from "~/features/billing/catalog";
import type {
  PaymentOrderStatus,
  PaymentReconciliationStatus,
  PurchaseKind,
} from "~/features/billing/types";
import { users } from "./auth";
import { billingPeriods } from "./billing";

export const PURCHASE_KINDS = ["activation", "renewal", "upgrade", "scheduled_downgrade"] as const;

export const PAYMENT_ORDER_STATUSES = [
  "creating_payment",
  "pending",
  "paid",
  "failed",
  "expired",
  "cancelled",
  "refunded",
  "chargeback",
] as const;

export const PAYMENT_RECONCILIATION_STATUSES = [
  "not_required",
  "pending_review",
  "resolved",
] as const;

export const PAYMENT_EVENT_SOURCES = [
  "webhook",
  "status_sync",
  "worker_reconcile",
  "admin_reconcile",
] as const;

export const PAYMENT_EVENT_OUTCOMES = [
  "applied",
  "duplicate",
  "ignored_out_of_order",
  "reversal_flagged",
  "rejected",
] as const;

export type PaymentEventSummary = Record<string, string | number | boolean | null>;

export const paymentOrders = pgTable(
  "payment_orders",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    orderId: text("order_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetPlan: text("target_plan", { enum: PAID_PLAN_IDS }).notNull(),
    purchaseKind: text("purchase_kind", { enum: PURCHASE_KINDS }).$type<PurchaseKind>().notNull(),
    amountIdr: integer("amount_idr").notNull(),
    currency: text("currency").notNull().default("IDR"),
    creditsSnapshot: integer("credits_snapshot").notNull(),
    concurrentJobsSnapshot: integer("concurrent_jobs_snapshot").notNull(),
    maxPagesSnapshot: integer("max_pages_snapshot").notNull(),
    status: text("status", { enum: PAYMENT_ORDER_STATUSES })
      .$type<PaymentOrderStatus>()
      .notNull()
      .default("creating_payment"),
    snapToken: text("snap_token"),
    redirectUrl: text("redirect_url"),
    providerTransactionId: text("provider_transaction_id"),
    providerPaymentType: text("provider_payment_type"),
    providerTransactionStatus: text("provider_transaction_status"),
    providerFraudStatus: text("provider_fraud_status"),
    providerStatusCode: text("provider_status_code"),
    activatedPeriodId: text("activated_period_id").references(() => billingPeriods.id, {
      onDelete: "set null",
    }),
    reconciliationStatus: text("reconciliation_status", {
      enum: PAYMENT_RECONCILIATION_STATUSES,
    })
      .$type<PaymentReconciliationStatus>()
      .notNull()
      .default("not_required"),
    reconciliationNote: text("reconciliation_note"),
    idempotencyKey: text("idempotency_key"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("payment_orders_order_id_unique").on(table.orderId),
    uniqueIndex("payment_orders_user_idem_unique")
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    uniqueIndex("payment_orders_active_checkout_unique")
      .on(table.userId)
      .where(sql`${table.status} IN ('creating_payment', 'pending')`),
    index("payment_orders_user_created_idx").on(table.userId, table.createdAt),
    index("payment_orders_status_created_idx").on(table.status, table.createdAt),
    index("payment_orders_reconcile_idx").on(table.reconciliationStatus, table.createdAt),
    check("payment_orders_amount_check", sql`${table.amountIdr} > 0 AND ${table.currency} = 'IDR'`),
    check("payment_orders_credits_check", sql`${table.creditsSnapshot} > 0`),
    check("payment_orders_concurrency_check", sql`${table.concurrentJobsSnapshot} >= 1`),
    check("payment_orders_pages_check", sql`${table.maxPagesSnapshot} >= 1`),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    paymentOrderId: text("payment_order_id")
      .notNull()
      .references(() => paymentOrders.id, { onDelete: "cascade" }),
    orderId: text("order_id").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    source: text("source", { enum: PAYMENT_EVENT_SOURCES }).notNull(),
    providerTransactionId: text("provider_transaction_id"),
    providerStatus: text("provider_status").notNull(),
    fraudStatus: text("fraud_status"),
    statusCode: text("status_code"),
    grossAmountRaw: text("gross_amount_raw"),
    signatureVerified: boolean("signature_verified").notNull().default(false),
    outcome: text("outcome", { enum: PAYMENT_EVENT_OUTCOMES }).notNull(),
    payloadDigest: text("payload_digest").notNull(),
    safeSummary: jsonb("safe_summary").$type<PaymentEventSummary>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("payment_events_dedupe_key_unique").on(table.dedupeKey),
    index("payment_events_order_created_idx").on(table.paymentOrderId, table.createdAt),
  ],
);

export type PaymentOrderRow = typeof paymentOrders.$inferSelect;
export type InsertPaymentOrderRow = typeof paymentOrders.$inferInsert;
export type PaymentEventRow = typeof paymentEvents.$inferSelect;
export type InsertPaymentEventRow = typeof paymentEvents.$inferInsert;
