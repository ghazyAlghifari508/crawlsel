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
} from "~/features/admin/services/operations";
import { readAdminUserDetail } from "~/features/admin/services/queries";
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
    expect(detail?.orders).toHaveLength(1);
    expect(JSON.stringify([listed, detail?.orders, reconciled])).not.toContain(secret);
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
