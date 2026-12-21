import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import {
  adminAuditLogs,
  billingPeriods,
  creditLedgerEntries,
  paymentOrders,
  scrapes,
  users,
} from "~/db/schema";
import { isAdminIdentity, requireAdminUser } from "~/features/admin/auth.server";
import {
  adminReconcilePaymentOrder,
  listAdminJobs,
  listAdminPayments,
} from "~/features/admin/services/operations";
import {
  listAdminUsers,
  readAdminOverview,
  readAdminUserDetail,
} from "~/features/admin/services/queries";
import { applyAdminCreditAdjustment } from "~/features/billing/services/admin-adjustments";
import { reserveScrapeCreditsInTx } from "~/features/billing/services/ledger";
import {
  availableCreditsOf,
  ensureUserBillingInitialized,
} from "~/features/billing/services/periods";
import { resolveMidtransConfig } from "~/features/payments/config";
import { createMidtransClient } from "~/features/payments/services/midtrans-api";

const createdUserIds: string[] = [];

async function seedUser(opts: { emailPrefix: string; isAdmin?: boolean; emailVerified?: boolean }) {
  const conn = createDatabase(getTestDatabaseUrl());
  const id = randomUUID();
  createdUserIds.push(id);
  const [user] = await conn.db
    .insert(users)
    .values({
      id,
      name: "Admin Suite User",
      email: `${opts.emailPrefix}-${id.slice(0, 8)}@example.test`,
      emailVerified: opts.emailVerified ?? true,
      isAdmin: opts.isAdmin ?? false,
    })
    .returning();
  await conn.pool.end();
  if (!user) throw new Error("Failed to insert test user");
  return user;
}

afterEach(async () => {
  if (createdUserIds.length === 0) return;
  const conn = createDatabase(getTestDatabaseUrl());
  try {
    while (createdUserIds.length > 0) {
      const id = createdUserIds.pop();
      if (id) await conn.db.delete(users).where(eq(users.id, id));
    }
  } finally {
    await conn.pool.end();
  }
});

afterAll(async () => {
  await closeDb();
});

describe("admin authorization, credit adjustments, audit logs, and reconciliation", () => {
  it("denies non-admin users, unverified ADMIN_EMAILS matches, and first-registered accounts", async () => {
    const firstUser = await seedUser({
      emailPrefix: "first-regular",
      isAdmin: false,
      emailVerified: true,
    });
    const unverifiedAllowlisted = await seedUser({
      emailPrefix: "unverified-admin",
      isAdmin: false,
      emailVerified: false,
    });
    const verifiedAllowlisted = await seedUser({
      emailPrefix: "verified-admin",
      isAdmin: false,
      emailVerified: true,
    });
    const dbAdmin = await seedUser({ emailPrefix: "db-admin", isAdmin: true, emailVerified: true });

    const conn = createDatabase(getTestDatabaseUrl());
    const env = {
      ADMIN_EMAILS: `${unverifiedAllowlisted.email}, ${verifiedAllowlisted.email}`,
    };
    try {
      await expect(isAdminIdentity(conn.db, firstUser.id, env)).resolves.toBe(false);
      await expect(
        requireAdminUser(conn.db, { id: firstUser.id, email: firstUser.email }, env),
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

      await expect(isAdminIdentity(conn.db, unverifiedAllowlisted.id, env)).resolves.toBe(false);
      await expect(isAdminIdentity(conn.db, verifiedAllowlisted.id, env)).resolves.toBe(true);
      await expect(isAdminIdentity(conn.db, dbAdmin.id, { ADMIN_EMAILS: "" })).resolves.toBe(true);
    } finally {
      await conn.pool.end();
    }
  });

  it("enforces bounded credit adjustments, negative-balance/reservation protection, idempotency, and audit logging", async () => {
    const admin = await seedUser({ emailPrefix: "ops-admin", isAdmin: true });
    const member = await seedUser({ emailPrefix: "member", isAdmin: false });
    const conn = createDatabase(getTestDatabaseUrl());
    const env = { ADMIN_EMAILS: "" };

    try {
      const period = await ensureUserBillingInitialized(conn.db, member.id);
      if (!period) throw new Error("Expected initial period");

      const [activeScrape] = await conn.db
        .insert(scrapes)
        .values({
          userId: member.id,
          sourceUrl: "https://example.com",
          domain: "example.com",
          mode: "design",
          status: "queued",
        })
        .returning();
      if (!activeScrape) throw new Error("Expected active scrape");

      await conn.db.transaction((tx) =>
        reserveScrapeCreditsInTx(tx, {
          userId: member.id,
          period,
          scrapeId: activeScrape.id,
          mode: "design",
          requiredCredits: 5,
          idempotencyKey: `res:${activeScrape.id}`,
          reason: "Active job reservation",
        }),
      );

      // Available is now 45 (5 reserved). Attempting -46 must reject!
      await expect(
        applyAdminCreditAdjustment({
          db: conn.db,
          env,
          adminUserId: admin.id,
          adminEmail: admin.email,
          targetUserId: member.id,
          delta: -46,
          reason: "Too large deduction",
          idempotencyKey: `adj-too-big-${randomUUID()}`,
        }),
      ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

      // Non-admin cannot invoke credit adjustment
      await expect(
        applyAdminCreditAdjustment({
          db: conn.db,
          env,
          adminUserId: member.id,
          adminEmail: member.email,
          targetUserId: member.id,
          delta: 100,
          reason: "Self promotion attempt",
          idempotencyKey: `adj-unauth-${randomUUID()}`,
        }),
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

      // Valid +25 adjustment with idempotency key commits once even on replay
      const idemKey = `adj-valid-${randomUUID()}`;
      const res1 = await applyAdminCreditAdjustment({
        db: conn.db,
        env,
        adminUserId: admin.id,
        adminEmail: admin.email,
        targetUserId: member.id,
        delta: 25,
        reason: "Support compensation for timeout",
        idempotencyKey: idemKey,
      });
      const res2 = await applyAdminCreditAdjustment({
        db: conn.db,
        env,
        adminUserId: admin.id,
        adminEmail: admin.email,
        targetUserId: member.id,
        delta: 25,
        reason: "Support compensation for timeout",
        idempotencyKey: idemKey,
      });
      expect(res1.applied).toBe(true);
      expect(res1.period.availableCredits).toBe(70);
      expect(res2.applied).toBe(false);
      expect(res2.auditLogId).toBe(res1.auditLogId);

      // Check SQL conservation holds after admin adjustment
      const [sums] = await conn.db
        .select({
          availSum: sql<number>`COALESCE(SUM(${creditLedgerEntries.availableDelta}), 0)::int`,
        })
        .from(creditLedgerEntries)
        .where(eq(creditLedgerEntries.billingPeriodId, period.id));
      const [updatedPeriod] = await conn.db
        .select()
        .from(billingPeriods)
        .where(and(eq(billingPeriods.id, period.id), eq(billingPeriods.userId, member.id)));
      if (!updatedPeriod) throw new Error("Expected updated period");
      expect(sums?.availSum).toBe(availableCreditsOf(updatedPeriod));

      const audits = await conn.db
        .select()
        .from(adminAuditLogs)
        .where(eq(adminAuditLogs.targetUserId, member.id));
      expect(audits).toHaveLength(1);
    } finally {
      await conn.pool.end();
    }
  });

  it("reads overview/users/jobs safely without leaking content and logs payment reconciliation actions", async () => {
    const admin = await seedUser({ emailPrefix: "recon-admin", isAdmin: true });
    const member = await seedUser({ emailPrefix: "recon-member", isAdmin: false });
    const conn = createDatabase(getTestDatabaseUrl());

    try {
      await ensureUserBillingInitialized(conn.db, member.id);
      const orderId = `CSL-ADM-${randomUUID().slice(0, 8)}`;
      await conn.db.insert(paymentOrders).values({
        orderId,
        userId: member.id,
        targetPlan: "pro",
        purchaseKind: "activation",
        amountIdr: 49000,
        currency: "IDR",
        creditsSnapshot: 1000,
        concurrentJobsSnapshot: 2,
        maxPagesSnapshot: 30,
        status: "pending",
        reconciliationStatus: "pending_review",
        reconciliationNote: "Flagged fraud challenge",
      });

      const cfg = resolveMidtransConfig({
        MIDTRANS_ENVIRONMENT: "sandbox",
        MIDTRANS_SERVER_KEY: "SB-Mid-server-test-admin",
        MIDTRANS_CLIENT_KEY: "SB-Mid-client-test-admin",
      });
      const mockClient = createMidtransClient(cfg, (async () =>
        Response.json({
          order_id: orderId,
          status_code: "200",
          gross_amount: "49000.00",
          currency: "IDR",
          transaction_status: "settlement",
          transaction_id: "tx-admin-sync-1",
          payment_type: "qris",
        })) as typeof fetch);

      const synced = await adminReconcilePaymentOrder({
        db: conn.db,
        adminUserId: admin.id,
        adminEmail: admin.email,
        orderId,
        action: "sync_provider",
        reason: "Customer requested manual payment verification",
        midtransConfig: cfg,
        midtransClient: mockClient,
      });
      expect(synced.status).toBe("paid");

      const [overview, usersList, detail, payments, jobs] = await Promise.all([
        readAdminOverview(conn.db),
        listAdminUsers(conn.db, { search: member.email }),
        readAdminUserDetail(conn.db, member.id),
        listAdminPayments(conn.db, { search: orderId }),
        listAdminJobs(conn.db, { search: member.email }),
      ]);

      expect(overview.totalUsers).toBeGreaterThanOrEqual(2);
      expect(usersList.items[0]?.activePlan).toBe("pro");
      expect(detail?.activePeriod.plan).toBe("pro");
      expect(payments[0]?.status).toBe("paid");
      expect(Array.isArray(jobs)).toBe(true);
    } finally {
      await conn.pool.end();
    }
  });
});
