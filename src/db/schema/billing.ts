import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { PLAN_IDS } from "~/features/billing/catalog";
import type { BillingPeriodStatus, CreditLedgerEntryType } from "~/features/billing/types";
import { SCRAPE_MODES, type ScrapeMode } from "~/features/scrape/types/status";
import { users } from "./auth";
import { scrapes } from "./scrape";

export const BILLING_PERIOD_STATUSES = ["active", "scheduled", "expired", "superseded"] as const;
export const CREDIT_OPERATION_STATUSES = ["reserved", "settled", "released"] as const;
export const CREDIT_LEDGER_ENTRY_TYPES = [
  "allocation",
  "reservation",
  "consumption",
  "release",
  "admin_adjustment",
] as const;
export const ADMIN_AUDIT_ACTIONS = [
  "credit_adjustment",
  "payment_reconcile",
  "reconciliation_resolve",
  "template_publish",
  "template_unpublish",
  "template_delete",
] as const;

export const billingPeriods = pgTable(
  "billing_periods",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: text("plan", { enum: PLAN_IDS }).notNull(),
    status: text("status", { enum: BILLING_PERIOD_STATUSES })
      .$type<BillingPeriodStatus>()
      .notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    anchorDay: integer("anchor_day").notNull(),
    priceIdrSnapshot: integer("price_idr_snapshot").notNull(),
    allocatedCredits: integer("allocated_credits").notNull(),
    concurrentJobsLimit: integer("concurrent_jobs_limit").notNull(),
    maxPagesPerCrawl: integer("max_pages_per_crawl").notNull(),
    creditsUsed: integer("credits_used").notNull().default(0),
    creditsReserved: integer("credits_reserved").notNull().default(0),
    creditsAdjusted: integer("credits_adjusted").notNull().default(0),
    allocationGrantedAt: timestamp("allocation_granted_at", { withTimezone: true }),
    paymentOrderId: text("payment_order_id"),
    supersededByPeriodId: text("superseded_by_period_id"),
    operationIdempotencyKey: text("operation_idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("billing_periods_op_idem_unique").on(table.operationIdempotencyKey),
    uniqueIndex("billing_periods_active_user_unique")
      .on(table.userId)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex("billing_periods_scheduled_user_unique")
      .on(table.userId)
      .where(sql`${table.status} = 'scheduled'`),
    index("billing_periods_user_created_idx").on(table.userId, table.createdAt),
    index("billing_periods_status_end_idx").on(table.status, table.periodEnd),
    check("billing_periods_window_check", sql`${table.periodEnd} > ${table.periodStart}`),
    check("billing_periods_anchor_day_check", sql`${table.anchorDay} BETWEEN 1 AND 31`),
    check("billing_periods_price_check", sql`${table.priceIdrSnapshot} >= 0`),
    check("billing_periods_allocated_check", sql`${table.allocatedCredits} >= 0`),
    check("billing_periods_concurrency_check", sql`${table.concurrentJobsLimit} >= 1`),
    check("billing_periods_max_pages_check", sql`${table.maxPagesPerCrawl} >= 1`),
    check(
      "billing_periods_balances_check",
      sql`${table.creditsUsed} >= 0 AND ${table.creditsReserved} >= 0 AND (${table.allocatedCredits} + ${table.creditsAdjusted} - ${table.creditsUsed} - ${table.creditsReserved}) >= 0`,
    ),
  ],
);

export const creditOperations = pgTable(
  "credit_operations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    billingPeriodId: text("billing_period_id")
      .notNull()
      .references(() => billingPeriods.id, { onDelete: "cascade" }),
    scrapeId: text("scrape_id").references(() => scrapes.id, { onDelete: "set null" }),
    scrapeReference: text("scrape_reference").notNull(),
    mode: text("mode", { enum: SCRAPE_MODES }).$type<ScrapeMode>().notNull(),
    status: text("status", { enum: CREDIT_OPERATION_STATUSES }).notNull().default("reserved"),
    idempotencyKey: text("idempotency_key").notNull(),
    reservedCredits: integer("reserved_credits").notNull(),
    settledCredits: integer("settled_credits"),
    measuredUnits: integer("measured_units"),
    settlementReason: text("settlement_reason"),
    reservedAt: timestamp("reserved_at", { withTimezone: true }).defaultNow().notNull(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("credit_operations_user_idem_unique").on(table.userId, table.idempotencyKey),
    uniqueIndex("credit_operations_active_scrape_unique")
      .on(table.scrapeId)
      .where(sql`${table.status} = 'reserved' AND ${table.scrapeId} IS NOT NULL`),
    index("credit_operations_period_idx").on(table.billingPeriodId, table.status),
    index("credit_operations_scrape_idx").on(table.scrapeId),
    check(
      "credit_operations_bounds_check",
      sql`${table.reservedCredits} > 0 AND (${table.settledCredits} IS NULL OR (${table.settledCredits} >= 0 AND ${table.settledCredits} <= ${table.reservedCredits}))`,
    ),
  ],
);

export const creditLedgerEntries = pgTable(
  "credit_ledger_entries",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    operationKey: text("operation_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    billingPeriodId: text("billing_period_id")
      .notNull()
      .references(() => billingPeriods.id, { onDelete: "cascade" }),
    creditOperationId: text("credit_operation_id").references(() => creditOperations.id, {
      onDelete: "set null",
    }),
    paymentOrderId: text("payment_order_id"),
    adminAuditId: text("admin_audit_id"),
    entryType: text("entry_type", { enum: CREDIT_LEDGER_ENTRY_TYPES })
      .$type<CreditLedgerEntryType>()
      .notNull(),
    amount: integer("amount").notNull(),
    availableDelta: integer("available_delta").notNull(),
    reservedDelta: integer("reserved_delta").notNull(),
    consumedDelta: integer("consumed_delta").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("credit_ledger_entries_op_key_unique").on(table.operationKey),
    index("credit_ledger_entries_user_created_idx").on(table.userId, table.createdAt),
    index("credit_ledger_entries_period_idx").on(table.billingPeriodId, table.createdAt),
    check(
      "credit_ledger_entries_conservation_check",
      sql`${table.amount} > 0 AND (
        (${table.entryType} = 'allocation' AND ${table.availableDelta} = ${table.amount} AND ${table.reservedDelta} = 0 AND ${table.consumedDelta} = 0)
        OR (${table.entryType} = 'reservation' AND ${table.availableDelta} = -${table.amount} AND ${table.reservedDelta} = ${table.amount} AND ${table.consumedDelta} = 0)
        OR (${table.entryType} = 'consumption' AND ${table.availableDelta} = 0 AND ${table.reservedDelta} = -${table.amount} AND ${table.consumedDelta} = ${table.amount})
        OR (${table.entryType} = 'release' AND ${table.availableDelta} = ${table.amount} AND ${table.reservedDelta} = -${table.amount} AND ${table.consumedDelta} = 0)
        OR (${table.entryType} = 'admin_adjustment' AND abs(${table.availableDelta}) = ${table.amount} AND ${table.availableDelta} <> 0 AND ${table.reservedDelta} = 0 AND ${table.consumedDelta} = 0)
      )`,
    ),
  ],
);

export type AdminAuditMetadata = Record<string, string | number | boolean | null>;

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: text("actor_email").notNull(),
    targetUserId: text("target_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action", { enum: ADMIN_AUDIT_ACTIONS }).notNull(),
    idempotencyKey: text("idempotency_key"),
    creditDelta: integer("credit_delta"),
    reason: text("reason").notNull(),
    metadata: jsonb("metadata").$type<AdminAuditMetadata>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("admin_audit_logs_actor_action_idem_unique")
      .on(table.actorUserId, table.action, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("admin_audit_logs_target_created_idx").on(table.targetUserId, table.createdAt),
    index("admin_audit_logs_created_idx").on(table.createdAt),
  ],
);

export type BillingPeriodRow = typeof billingPeriods.$inferSelect;
export type InsertBillingPeriodRow = typeof billingPeriods.$inferInsert;
export type CreditOperationRow = typeof creditOperations.$inferSelect;
export type InsertCreditOperationRow = typeof creditOperations.$inferInsert;
export type CreditLedgerEntryRow = typeof creditLedgerEntries.$inferSelect;
export type InsertCreditLedgerEntryRow = typeof creditLedgerEntries.$inferInsert;
export type AdminAuditLogRow = typeof adminAuditLogs.$inferSelect;
export type InsertAdminAuditLogRow = typeof adminAuditLogs.$inferInsert;
