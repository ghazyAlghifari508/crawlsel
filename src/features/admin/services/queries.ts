import { and, count, desc, eq, gte, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { ServerEnv } from "~/config/env.server";
import type { Database } from "~/db/index.server";
import { adminAuditLogs, billingPeriods, paymentOrders, scrapes, users } from "~/db/schema";
import { adminAllowlistMatcher } from "~/features/admin/auth.server";
import { ADMIN_PAGE_SIZE } from "~/features/admin/components/admin-shell-context";
import { redactSourceUrl, toAdminPaymentOrder } from "~/features/admin/services/redaction";
import type {
  AdminAuditLogItem,
  AdminOverviewData,
  AdminPage,
  AdminPaymentOrder,
  AdminUserDetailData,
  AdminUserListItem,
  AdminUsersFilter,
} from "~/features/admin/types";
import type { PlanId } from "~/features/billing/catalog";
import {
  type BillingPageRequest,
  billingPageBounds,
  billingPageRequestSchema,
} from "~/features/billing/pagination";
import { readCreditActivityPage } from "~/features/billing/services/ledger-queries";
import {
  availableCreditsOf,
  type DbExecutor,
  reconcileUserBillingPeriodsInTx,
  toBillingPeriodSummary,
} from "~/features/billing/services/periods";
import { toPaymentOrderSummary } from "~/features/payments/services/checkout";
import { ACTIVE_SCRAPE_STATUSES } from "~/features/scrape/types/status";
import { sanitizeGoogleAvatarUrl } from "~/lib/avatar";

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
        targetEmail: users.email,
        action: adminAuditLogs.action,
        reason: adminAuditLogs.reason,
        creditDelta: adminAuditLogs.creditDelta,
        createdAt: adminAuditLogs.createdAt,
      })
      .from(adminAuditLogs)
      .leftJoin(users, eq(adminAuditLogs.targetUserId, users.id))
      .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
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
        targetEmail: row.targetEmail ?? null,
        action: row.action,
        reason: row.reason,
        creditDelta: row.creditDelta ?? null,
        createdAt: row.createdAt.toISOString(),
      }),
    ),
  };
}

function buildUsersWhere(filter: { search?: string; plan?: PlanId }): SQL | undefined {
  const conditions: SQL[] = [];
  const q = filter.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    const matched = or(ilike(users.email, pattern), ilike(users.name, pattern));
    if (matched) conditions.push(matched);
  }
  if (filter.plan) {
    conditions.push(eq(billingPeriods.plan, filter.plan));
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

async function readUserRows(
  executor: DbExecutor,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
  where: SQL | undefined,
  limit: number,
  offset: number,
): Promise<AdminUserListItem[]> {
  const rows = await executor
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      image: users.image,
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
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(limit)
    .offset(offset);

  const isAllowlisted = adminAllowlistMatcher(env);
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    image: sanitizeGoogleAvatarUrl(row.image),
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
  }));
}

async function countUsers(executor: DbExecutor, where?: SQL): Promise<number> {
  const [row] = await executor
    .select({ total: count() })
    .from(users)
    .leftJoin(
      billingPeriods,
      and(eq(billingPeriods.userId, users.id), eq(billingPeriods.status, "active")),
    )
    .where(where);
  return Number(row?.total ?? 0);
}

export async function listAdminUsers(
  db: Database,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
  options: { search?: string; plan?: PlanId; limit?: number; offset?: number } = {},
): Promise<{ items: AdminUserListItem[]; total: number }> {
  const limit = Math.min(Math.max(1, options.limit ?? 30), 100);
  const offset = Math.max(0, options.offset ?? 0);
  const where = buildUsersWhere(options);
  const [items, total] = await Promise.all([
    readUserRows(db, env, where, limit, offset),
    countUsers(db, where),
  ]);
  return { items, total };
}

export async function readAdminUsersPage(
  db: Database,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
  filter: AdminUsersFilter = {},
): Promise<AdminPage<AdminUserListItem>> {
  const request = billingPageRequestSchema.parse({
    page: filter.page ?? 1,
    pageSize: filter.pageSize ?? ADMIN_PAGE_SIZE,
  });
  const where = buildUsersWhere(filter);

  return db.transaction(
    async (tx) => {
      const [total, allTotal] = await Promise.all([
        countUsers(tx, where),
        where ? countUsers(tx) : Promise.resolve<number | null>(null),
      ]);
      const { offset, ...metadata } = billingPageBounds(total, request);
      const items = await readUserRows(tx, env, where, metadata.pageSize, offset);
      return { ...metadata, hasAny: (allTotal ?? total) > 0, items };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function readAdminUserPaymentsPage(
  db: Database,
  targetUserId: string,
  input: Partial<BillingPageRequest> = {},
  now: Date = new Date(),
): Promise<AdminPage<AdminPaymentOrder>> {
  const request = billingPageRequestSchema.parse({
    page: input.page ?? 1,
    pageSize: input.pageSize ?? ADMIN_PAGE_SIZE,
  });
  const where = eq(paymentOrders.userId, targetUserId);

  return db.transaction(
    async (tx) => {
      const [row] = await tx.select({ total: count() }).from(paymentOrders).where(where);
      const total = Number(row?.total ?? 0);
      const { offset, ...metadata } = billingPageBounds(total, request);
      const rows = await tx
        .select()
        .from(paymentOrders)
        .where(where)
        .orderBy(desc(paymentOrders.createdAt), desc(paymentOrders.id))
        .limit(metadata.pageSize)
        .offset(offset);
      return {
        ...metadata,
        hasAny: total > 0,
        items: rows.map((order) => toAdminPaymentOrder(toPaymentOrderSummary(order, now))),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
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
      image: users.image,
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

  const [recentPeriods, ordersPage, ledgerPage, jobsRows, auditRows] = await Promise.all([
    db
      .select()
      .from(billingPeriods)
      .where(eq(billingPeriods.userId, targetUserId))
      .orderBy(desc(billingPeriods.createdAt), desc(billingPeriods.id))
      .limit(10),
    readAdminUserPaymentsPage(db, targetUserId, { page: 1, pageSize: ADMIN_PAGE_SIZE }, now),
    readCreditActivityPage(db, targetUserId, { page: 1, pageSize: ADMIN_PAGE_SIZE }),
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
      .orderBy(desc(scrapes.createdAt), desc(scrapes.id))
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
      .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
      .limit(20),
  ]);

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      image: sanitizeGoogleAvatarUrl(user.image),
      emailVerified: user.emailVerified,
      createdAt: user.createdAt.toISOString(),
    },
    activePeriod: toBillingPeriodSummary(activePeriod),
    scheduledPeriod: scheduledPeriod ? toBillingPeriodSummary(scheduledPeriod) : null,
    recentPeriods: recentPeriods.map(toBillingPeriodSummary),
    ordersPage,
    ledgerPage: { ...ledgerPage, hasAny: ledgerPage.total > 0 },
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
        targetEmail: user.email,
        action: row.action,
        reason: row.reason,
        creditDelta: row.creditDelta ?? null,
        createdAt: row.createdAt.toISOString(),
      }),
    ),
  };
}
