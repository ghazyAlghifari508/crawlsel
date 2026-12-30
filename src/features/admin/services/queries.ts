import { and, count, desc, eq, gte, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { ServerEnv } from "~/config/env.server";
import type { Database } from "~/db/index.server";
import { adminAuditLogs, billingPeriods, paymentOrders, scrapes, users } from "~/db/schema";
import { adminAllowlistMatcher } from "~/features/admin/auth.server";
import { redactSourceUrl, toAdminPaymentOrder } from "~/features/admin/services/redaction";
import type {
  AdminAuditLogItem,
  AdminOverviewData,
  AdminUserDetailData,
  AdminUserListItem,
} from "~/features/admin/types";
import type { PlanId } from "~/features/billing/catalog";
import { listUserCreditLedger } from "~/features/billing/services/ledger-queries";
import {
  availableCreditsOf,
  reconcileUserBillingPeriodsInTx,
  toBillingPeriodSummary,
} from "~/features/billing/services/periods";
import { listUserPaymentOrders } from "~/features/payments/services/checkout";
import { ACTIVE_SCRAPE_STATUSES } from "~/features/scrape/types/status";

export async function readAdminOverview(
  db: Database,
  now: Date = new Date(),
): Promise<AdminOverviewData> {
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    [userCountRow],
    activePeriods,
    [activeJobsRow],
    [failed24hRow],
    [pendingOrdersRow],
    [flaggedOrdersRow],
    recentAudits,
  ] = await Promise.all([
    db.select({ total: count() }).from(users),
    db
      .select({ plan: billingPeriods.plan, total: count() })
      .from(billingPeriods)
      .where(eq(billingPeriods.status, "active"))
      .groupBy(billingPeriods.plan),
    db
      .select({ total: count() })
      .from(scrapes)
      .where(and(isNull(scrapes.deletedAt), inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES]))),
    db
      .select({ total: count() })
      .from(scrapes)
      .where(and(eq(scrapes.status, "failed"), gte(scrapes.updatedAt, since24h))),
    db
      .select({ total: count() })
      .from(paymentOrders)
      .where(inArray(paymentOrders.status, ["creating_payment", "pending"])),
    db
      .select({ total: count() })
      .from(paymentOrders)
      .where(eq(paymentOrders.reconciliationStatus, "pending_review")),
    db
      .select({
        id: adminAuditLogs.id,
        actorEmail: adminAuditLogs.actorEmail,
        targetUserId: adminAuditLogs.targetUserId,
        action: adminAuditLogs.action,
        reason: adminAuditLogs.reason,
        creditDelta: adminAuditLogs.creditDelta,
        createdAt: adminAuditLogs.createdAt,
      })
      .from(adminAuditLogs)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(10),
  ]);

  const planCounts = { free: 0, pro: 0, max: 0 };
  for (const row of activePeriods) {
    planCounts[row.plan] = Number(row.total);
  }

  return {
    totalUsers: Number(userCountRow?.total ?? 0),
    activePaidSubscriptions: { pro: planCounts.pro, max: planCounts.max },
    activeFreeSubscriptions: planCounts.free,
    totalActiveScrapeJobs: Number(activeJobsRow?.total ?? 0),
    totalFailedScrapeJobs24h: Number(failed24hRow?.total ?? 0),
    pendingCheckoutOrders: Number(pendingOrdersRow?.total ?? 0),
    flaggedReconciliationOrders: Number(flaggedOrdersRow?.total ?? 0),
    recentAuditLogs: recentAudits.map(
      (row): AdminAuditLogItem => ({
        id: row.id,
        actorEmail: row.actorEmail,
        targetUserId: row.targetUserId ?? null,
        action: row.action,
        reason: row.reason,
        creditDelta: row.creditDelta ?? null,
        createdAt: row.createdAt.toISOString(),
      }),
    ),
  };
}

export async function listAdminUsers(
  db: Database,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
  options: { search?: string; plan?: PlanId; limit?: number; offset?: number } = {},
): Promise<{ items: AdminUserListItem[]; total: number }> {
  const limit = Math.min(Math.max(1, options.limit ?? 30), 100);
  const offset = Math.max(0, options.offset ?? 0);
  const conditions: SQL[] = [];
  const q = options.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    const matched = or(ilike(users.email, pattern), ilike(users.name, pattern));
    if (matched) conditions.push(matched);
  }
  if (options.plan) {
    conditions.push(eq(billingPeriods.plan, options.plan));
  }

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerified: users.emailVerified,
      createdAt: users.createdAt,
      plan: billingPeriods.plan,
      allocatedCredits: billingPeriods.allocatedCredits,
      creditsAdjusted: billingPeriods.creditsAdjusted,
      creditsUsed: billingPeriods.creditsUsed,
      creditsReserved: billingPeriods.creditsReserved,
      periodEnd: billingPeriods.periodEnd,
    })
    .from(users)
    .leftJoin(
      billingPeriods,
      and(eq(billingPeriods.userId, users.id), eq(billingPeriods.status, "active")),
    )
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(limit)
    .offset(offset);

  const isAllowlisted = adminAllowlistMatcher(env);

  return {
    items: rows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      emailVerified: row.emailVerified,
      isAdmin: isAllowlisted(row),
      createdAt: row.createdAt.toISOString(),
      activePlan: row.plan ?? null,
      availableCredits:
        row.allocatedCredits !== null &&
        row.creditsAdjusted !== null &&
        row.creditsUsed !== null &&
        row.creditsReserved !== null
          ? availableCreditsOf({
              allocatedCredits: row.allocatedCredits,
              creditsAdjusted: row.creditsAdjusted,
              creditsUsed: row.creditsUsed,
              creditsReserved: row.creditsReserved,
            })
          : 0,
      allocatedCredits: row.allocatedCredits ?? 0,
      reservedCredits: row.creditsReserved ?? 0,
      consumedCredits: row.creditsUsed ?? 0,
      periodEnd: row.periodEnd ? row.periodEnd.toISOString() : null,
    })),
    total: rows.length,
  };
}

export async function readAdminUserDetail(
  db: Database,
  targetUserId: string,
  now: Date = new Date(),
): Promise<AdminUserDetailData | null> {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerified: users.emailVerified,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!user) return null;

  const { activePeriod, scheduledPeriod } = await db.transaction((tx) =>
    reconcileUserBillingPeriodsInTx(tx, targetUserId, now),
  );

  const [recentPeriods, orders, ledgerPage, jobsRows, auditRows] = await Promise.all([
    db
      .select()
      .from(billingPeriods)
      .where(eq(billingPeriods.userId, targetUserId))
      .orderBy(desc(billingPeriods.createdAt))
      .limit(10),
    listUserPaymentOrders(db, targetUserId, { limit: 20, now }),
    listUserCreditLedger(db, targetUserId, { limit: 25 }),
    db
      .select({
        id: scrapes.id,
        userId: scrapes.userId,
        sourceUrl: scrapes.sourceUrl,
        domain: scrapes.domain,
        mode: scrapes.mode,
        status: scrapes.status,
        metadata: scrapes.metadata,
        createdAt: scrapes.createdAt,
        updatedAt: scrapes.updatedAt,
      })
      .from(scrapes)
      .where(and(eq(scrapes.userId, targetUserId), isNull(scrapes.deletedAt)))
      .orderBy(desc(scrapes.createdAt))
      .limit(15),
    db
      .select({
        id: adminAuditLogs.id,
        actorEmail: adminAuditLogs.actorEmail,
        targetUserId: adminAuditLogs.targetUserId,
        action: adminAuditLogs.action,
        reason: adminAuditLogs.reason,
        creditDelta: adminAuditLogs.creditDelta,
        createdAt: adminAuditLogs.createdAt,
      })
      .from(adminAuditLogs)
      .where(eq(adminAuditLogs.targetUserId, targetUserId))
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(20),
  ]);

  return {
    user: {
      ...user,
      createdAt: user.createdAt.toISOString(),
    },
    activePeriod: toBillingPeriodSummary(activePeriod),
    scheduledPeriod: scheduledPeriod ? toBillingPeriodSummary(scheduledPeriod) : null,
    recentPeriods: recentPeriods.map(toBillingPeriodSummary),
    orders: orders.map(toAdminPaymentOrder),
    ledger: ledgerPage.items,
    jobs: jobsRows.map((row) => ({
      id: row.id,
      userId: row.userId,
      ownerEmail: user.email,
      sourceUrl: redactSourceUrl(row.sourceUrl),
      domain: row.domain,
      mode: row.mode,
      status: row.status,
      errorDetail: row.metadata.errorDetail ? String(row.metadata.errorDetail) : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    auditLogs: auditRows.map(
      (row): AdminAuditLogItem => ({
        id: row.id,
        actorEmail: row.actorEmail,
        targetUserId: row.targetUserId ?? null,
        action: row.action,
        reason: row.reason,
        creditDelta: row.creditDelta ?? null,
        createdAt: row.createdAt.toISOString(),
      }),
    ),
  };
}
