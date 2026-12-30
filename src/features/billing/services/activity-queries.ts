import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "~/db/index.server";
import { billingPeriods, creditLedgerEntries, creditOperations, scrapes } from "~/db/schema";
import {
  type BillingPage,
  billingPageBounds,
  type CreditActivityFilter,
  type CreditActivityPageRequest,
  creditActivityPageRequestSchema,
} from "~/features/billing/pagination";
import type { CreditActivityItem, CreditActivityKind } from "~/features/billing/types";
import { type ActivityKeyEntry, projectCreditActivities } from "./activity-projection";

const activityKeyRowSchema = z.object({
  activity_key: z.string().min(1),
  activity_kind: z.enum(["extraction", "allocation", "adjustment"]),
  occurred_at: z.union([z.date(), z.string()]),
});

const activityCountRowSchema = z.object({
  total: z.union([z.number(), z.string()]),
});

const FILTER_TO_KIND: Record<Exclude<CreditActivityFilter, "all">, CreditActivityKind> = {
  extractions: "extraction",
  allocations: "allocation",
  adjustments: "adjustment",
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function buildFilteredCte(userId: string, filter: CreditActivityFilter) {
  const kindFilter = filter === "all" ? sql`TRUE` : sql`activity_kind = ${FILTER_TO_KIND[filter]}`;
  return sql`
    WITH base AS (
      SELECT
        CASE
          WHEN cle.credit_operation_id IS NOT NULL AND co.id IS NOT NULL
            THEN 'op:' || co.id
          ELSE 'entry:' || cle.id
        END AS activity_key,
        CASE
          WHEN cle.credit_operation_id IS NOT NULL AND co.id IS NOT NULL
            THEN 'extraction'
          WHEN cle.entry_type = 'allocation'
            THEN 'allocation'
          WHEN cle.entry_type = 'admin_adjustment'
            THEN 'adjustment'
          ELSE 'extraction'
        END AS activity_kind,
        cle.created_at AS entry_created_at
      FROM ${creditLedgerEntries} cle
      LEFT JOIN ${creditOperations} co
        ON cle.credit_operation_id = co.id
       AND co.user_id = ${userId}
      WHERE cle.user_id = ${userId}
    ),
    grouped AS (
      SELECT
        activity_key,
        MAX(activity_kind) AS activity_kind,
        MAX(entry_created_at) AS occurred_at
      FROM base
      GROUP BY activity_key
    ),
    filtered AS (
      SELECT activity_key, activity_kind, occurred_at
      FROM grouped
      WHERE ${kindFilter}
    )
  `;
}

/**
 * Returns an owner-scoped, server-paginated page of logical credit activities.
 * Grouping and filtering execute inside a single read-only repeatable-read
 * PostgreSQL snapshot BEFORE LIMIT/OFFSET so correlated transactions are never
 * split across page boundaries and page totals reflect logical activities.
 */
export async function readCreditActivityProjectionPage(
  db: Database,
  userId: string,
  input: CreditActivityPageRequest,
): Promise<BillingPage<CreditActivityItem>> {
  const request = creditActivityPageRequestSchema.parse(input);
  const cte = buildFilteredCte(userId, request.filter);

  return db.transaction(
    async (tx) => {
      const countRes = await tx.execute(sql`${cte} SELECT COUNT(*)::int AS total FROM filtered`);
      const parsedCount = activityCountRowSchema.parse(countRes.rows[0] ?? { total: 0 });
      const total = Number(parsedCount.total);
      const { offset, ...metadata } = billingPageBounds(total, request);

      if (total === 0) {
        return { ...metadata, items: [] };
      }

      const keyRes = await tx.execute(sql`
        ${cte}
        SELECT activity_key, activity_kind, occurred_at
        FROM filtered
        ORDER BY occurred_at DESC, activity_key DESC
        LIMIT ${metadata.pageSize}
        OFFSET ${offset}
      `);

      const pageKeys: ActivityKeyEntry[] = keyRes.rows.map((raw) => {
        const parsed = activityKeyRowSchema.parse(raw);
        return {
          activityKey: parsed.activity_key,
          activityKind: parsed.activity_kind,
          occurredAt: toIso(parsed.occurred_at),
        };
      });

      const opIds = pageKeys
        .filter((entry) => entry.activityKey.startsWith("op:"))
        .map((entry) => entry.activityKey.slice(3));
      const entryIds = pageKeys
        .filter((entry) => entry.activityKey.startsWith("entry:"))
        .map((entry) => entry.activityKey.slice(6));

      if (opIds.length === 0 && entryIds.length === 0) {
        return { ...metadata, items: [] };
      }

      const targetPredicate =
        opIds.length > 0 && entryIds.length > 0
          ? or(
              inArray(creditLedgerEntries.creditOperationId, opIds),
              inArray(creditLedgerEntries.id, entryIds),
            )
          : opIds.length > 0
            ? inArray(creditLedgerEntries.creditOperationId, opIds)
            : inArray(creditLedgerEntries.id, entryIds);

      const detailRows = await tx
        .select({
          id: creditLedgerEntries.id,
          entryType: creditLedgerEntries.entryType,
          amount: creditLedgerEntries.amount,
          availableDelta: creditLedgerEntries.availableDelta,
          reservedDelta: creditLedgerEntries.reservedDelta,
          consumedDelta: creditLedgerEntries.consumedDelta,
          reason: creditLedgerEntries.reason,
          billingPeriodId: creditLedgerEntries.billingPeriodId,
          billingPeriodPlan: billingPeriods.plan,
          billingPeriodPaymentOrderId: billingPeriods.paymentOrderId,
          creditOperationId: creditLedgerEntries.creditOperationId,
          operationId: creditOperations.id,
          operationStatus: creditOperations.status,
          scrapeReference: creditOperations.scrapeReference,
          scrapeMode: creditOperations.mode,
          scrapeDomain: scrapes.domain,
          paymentOrderId: creditLedgerEntries.paymentOrderId,
          createdAt: creditLedgerEntries.createdAt,
        })
        .from(creditLedgerEntries)
        .leftJoin(
          creditOperations,
          and(
            eq(creditLedgerEntries.creditOperationId, creditOperations.id),
            eq(creditOperations.userId, userId),
          ),
        )
        .leftJoin(
          scrapes,
          and(eq(creditOperations.scrapeId, scrapes.id), eq(scrapes.userId, userId)),
        )
        .leftJoin(
          billingPeriods,
          and(
            eq(creditLedgerEntries.billingPeriodId, billingPeriods.id),
            eq(billingPeriods.userId, userId),
          ),
        )
        .where(and(eq(creditLedgerEntries.userId, userId), targetPredicate))
        .orderBy(asc(creditLedgerEntries.createdAt), asc(creditLedgerEntries.id));

      return {
        ...metadata,
        items: projectCreditActivities(pageKeys, detailRows),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
