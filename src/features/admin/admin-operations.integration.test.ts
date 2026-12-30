import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase, type DatabaseConnection } from "~/db/index.server";
import { adminAuditLogs, paymentOrders, scrapes } from "~/db/schema";
import {
  adminReconcilePaymentOrder,
  listAdminJobs,
  listAdminPayments,
  readAdminJobsPage,
  readAdminPaymentsPage,
} from "~/features/admin/services/operations";
import {
  readAdminUserDetail,
  readAdminUserPaymentsPage,
  readAdminUsersPage,
} from "~/features/admin/services/queries";
import { removeSeededUsers, seedUser } from "~/features/admin/test-fixtures";
import { ensureUserBillingInitialized } from "~/features/billing/services/periods";
import { resolveMidtransConfig } from "~/features/payments/config";
import { createMidtransClient } from "~/features/payments/services/midtrans-api";

const midtransConfig = resolveMidtransConfig({
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "SB-Mid-server-test-admin",
  MIDTRANS_CLIENT_KEY: "SB-Mid-client-test-admin",
});

/** A provider that reports the order as settled, without any network access. */
function settledProvider(orderId: string) {
  return createMidtransClient(midtransConfig, (async () =>
    Response.json({
      order_id: orderId,
      status_code: "200",
      gross_amount: "49000.00",
      currency: "IDR",
      transaction_status: "settlement",
      transaction_id: `tx-${orderId}`,
      payment_type: "qris",
    })) as typeof fetch);
}

let conn: DatabaseConnection;

beforeAll(() => {
  conn = createDatabase(getTestDatabaseUrl());
});
afterEach(removeSeededUsers);
afterAll(async () => {
  await conn.pool.end();
});

async function seedOrder(reconciliationStatus: "pending_review" | "not_required") {
  const admin = await seedUser({ emailPrefix: "order-admin" });
  const member = await seedUser({ emailPrefix: "order-member" });
  await ensureUserBillingInitialized(conn.db, member.id);
  const orderId = `CSL-SEC-${randomUUID().slice(0, 8)}`;
  const secret = randomUUID();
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
    reconciliationStatus,
    reconciliationNote: "Provider gross amount mismatch.",
    snapToken: `snap-${secret}`,
    redirectUrl: `https://app.sandbox.midtrans.com/snap/v4/redirection/${secret}`,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const reconcile = (action: "sync_provider" | "resolve_review", adminUserId = admin.id) =>
    adminReconcilePaymentOrder({
      db: conn.db,
      adminUserId,
      adminEmail: admin.email,
      orderId,
      action,
      reason: "Verified by support",
      midtransConfig,
      midtransClient: settledProvider(orderId),
    });
  return { admin, member, orderId, secret, reconcile };
}

const readOrder = async (orderId: string) => {
  const [row] = await conn.db
    .select()
    .from(paymentOrders)
    .where(eq(paymentOrders.orderId, orderId));
  if (!row) throw new Error("Expected the seeded order");
  return row;
};

const readAudits = (targetUserId: string) =>
  conn.db.select().from(adminAuditLogs).where(eq(adminAuditLogs.targetUserId, targetUserId));

describe("admin data minimisation", () => {
  it("never returns another user's checkout token or redirect address", async () => {
    const { member, orderId, secret, reconcile } = await seedOrder("pending_review");

    const listed = await listAdminPayments(conn.db, { search: orderId });
    const detail = await readAdminUserDetail(conn.db, member.id);
    const reconciled = await reconcile("resolve_review");

    expect(listed).toHaveLength(1);
    expect(detail?.ordersPage.items).toHaveLength(1);
    expect(JSON.stringify([listed, detail?.ordersPage.items, reconciled])).not.toContain(secret);
  });

  it("shows where a job pointed without its query string or fragment", async () => {
    const member = await seedUser({ emailPrefix: "job-member" });
    const secret = randomUUID().replaceAll("-", "");
    const path = `/reset-${secret.slice(0, 8)}`;
    await conn.db.insert(scrapes).values({
      userId: member.id,
      sourceUrl: `https://example.com${path}?token=${secret}#access=${secret}`,
      domain: "example.com",
      mode: "html",
      status: "failed",
    });

    const listed = await listAdminJobs(conn.db, { search: member.email });
    const detail = await readAdminUserDetail(conn.db, member.id);

    expect(listed.map((job) => job.sourceUrl)).toEqual([`https://example.com${path}`]);
    expect(detail?.jobs.map((job) => job.sourceUrl)).toEqual([`https://example.com${path}`]);
    await expect(listAdminJobs(conn.db, { search: secret })).resolves.toEqual([]);
    await expect(listAdminJobs(conn.db, { search: path })).resolves.toHaveLength(1);
  });
});

describe("admin payment reconciliation", () => {
  it("resolves only an order that is awaiting review, keeping the replaced note", async () => {
    const { member, orderId, reconcile } = await seedOrder("pending_review");

    await reconcile("resolve_review");
    await expect(reconcile("resolve_review")).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const audits = await readAudits(member.id);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.metadata).toMatchObject({
      orderId,
      previousReconciliationStatus: "pending_review",
      previousReconciliationNote: "Provider gross amount mismatch.",
    });
  });

  it("does not resolve an order that was never flagged", async () => {
    const { member, orderId, reconcile } = await seedOrder("not_required");

    await expect(reconcile("resolve_review")).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    expect((await readOrder(orderId)).reconciliationStatus).toBe("not_required");
    expect(await readAudits(member.id)).toHaveLength(0);
  });

  it("rolls a provider sync back when its audit record cannot be written", async () => {
    const { orderId, reconcile } = await seedOrder("not_required");

    // No such actor: the audit insert violates its foreign key.
    await expect(reconcile("sync_provider", `missing-${randomUUID()}`)).rejects.toThrow();

    const order = await readOrder(orderId);
    expect(order.status).toBe("pending");
    expect(order.activatedPeriodId).toBeNull();
  });

  it("records the state before and after a provider sync", async () => {
    const { member, orderId, reconcile } = await seedOrder("not_required");

    await expect(reconcile("sync_provider")).resolves.toMatchObject({ status: "paid" });

    const audits = await readAudits(member.id);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.metadata).toMatchObject({
      orderId,
      previousStatus: "pending",
      resultStatus: "paid",
    });
  });
});

describe("admin server-side pagination", () => {
  it("counts total matching rows accurately, clamps out-of-range pages, and distinguishes filtered empty", async () => {
    const tag = randomUUID().slice(0, 8);
    const createdUsers = [];
    for (let i = 0; i < 3; i++) {
      createdUsers.push(await seedUser({ emailPrefix: `pg-${tag}-${i}` }));
    }
    const owner = createdUsers[0];
    if (!owner) throw new Error("Expected seeded owner");
    await ensureUserBillingInitialized(conn.db, owner.id);

    const orderStatuses = ["paid", "pending", "expired"] as const;
    for (let i = 0; i < 3; i++) {
      await conn.db.insert(paymentOrders).values({
        orderId: `CSL-PG-${tag}-${i}`,
        userId: owner.id,
        targetPlan: i === 2 ? "max" : "pro",
        purchaseKind: "activation",
        amountIdr: i === 2 ? 129000 : 49000,
        currency: "IDR",
        creditsSnapshot: i === 2 ? 3000 : 1000,
        concurrentJobsSnapshot: i === 2 ? 4 : 2,
        maxPagesSnapshot: i === 2 ? 50 : 30,
        status: orderStatuses[i] ?? "expired",
        reconciliationStatus: i === 1 ? "pending_review" : "not_required",
      });
      await conn.db.insert(scrapes).values({
        userId: owner.id,
        sourceUrl: `https://page-${tag}-${i}.example.test/docs`,
        domain: `page-${tag}-${i}.example.test`,
        mode: i === 2 ? "crawl" : "html",
        status: i === 0 ? "failed" : "completed",
      });
    }

    const env = { ADMIN_EMAILS: "" };
    const usersPage1 = await readAdminUsersPage(conn.db, env, {
      search: `pg-${tag}-`,
      page: 1,
      pageSize: 2,
    });
    const usersPage9 = await readAdminUsersPage(conn.db, env, {
      search: `pg-${tag}-`,
      page: 9,
      pageSize: 2,
    });
    expect(usersPage1.total).toBe(3);
    expect(usersPage1.pageCount).toBe(2);
    expect(usersPage1.items).toHaveLength(2);
    expect(usersPage9.page).toBe(2);
    expect(usersPage9.items).toHaveLength(1);
    const userIds = new Set([...usersPage1.items, ...usersPage9.items].map((u) => u.id));
    expect(userIds.size).toBe(3);

    const noUserMatch = await readAdminUsersPage(conn.db, env, {
      search: `nonexistent-${tag}`,
      page: 1,
      pageSize: 10,
    });
    expect(noUserMatch.total).toBe(0);
    expect(noUserMatch.hasAny).toBe(true);

    const ordersPage1 = await readAdminPaymentsPage(conn.db, {
      search: `CSL-PG-${tag}`,
      page: 1,
      pageSize: 2,
    });
    const ordersReview = await readAdminPaymentsPage(conn.db, {
      search: `CSL-PG-${tag}`,
      reconciliation: "pending_review",
      page: 1,
      pageSize: 10,
    });
    const userOrdersPage = await readAdminUserPaymentsPage(conn.db, owner.id, {
      page: 1,
      pageSize: 2,
    });
    expect(ordersPage1.total).toBe(3);
    expect(ordersPage1.items).toHaveLength(2);
    expect(ordersReview.total).toBe(1);
    expect(userOrdersPage.total).toBe(3);
    expect(userOrdersPage.items).toHaveLength(2);

    const jobsPage1 = await readAdminJobsPage(conn.db, {
      search: `page-${tag}-`,
      page: 1,
      pageSize: 2,
    });
    const jobsFailed = await readAdminJobsPage(conn.db, {
      search: `page-${tag}-`,
      status: "failed",
      page: 1,
      pageSize: 10,
    });
    expect(jobsPage1.total).toBe(3);
    expect(jobsPage1.items).toHaveLength(2);
    expect(jobsFailed.total).toBe(1);
    expect(jobsFailed.items[0]?.domain).toBe(`page-${tag}-0.example.test`);
  });
});
