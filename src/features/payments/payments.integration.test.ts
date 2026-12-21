import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import { billingPeriods, paymentEvents, paymentOrders, users } from "~/db/schema";
import {
  availableCreditsOf,
  ensureUserBillingInitialized,
} from "~/features/billing/services/periods";
import { resolveMidtransConfig } from "~/features/payments/config";
import { createPlanCheckout } from "~/features/payments/services/checkout";
import { applyProviderPaymentEvent } from "~/features/payments/services/events";
import {
  computeMidtransSignature,
  createMidtransClient,
} from "~/features/payments/services/midtrans-api";
import {
  reconcilePendingPayments,
  syncPaymentOrderStatus,
} from "~/features/payments/services/reconcile";

const createdUserIds: string[] = [];

const SANDBOX_CONFIG = resolveMidtransConfig({
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "SB-Mid-server-test-key-1234567890",
  MIDTRANS_CLIENT_KEY: "SB-Mid-client-test-key-1234567890",
});

const UNCONFIGURED = resolveMidtransConfig({
  MIDTRANS_ENVIRONMENT: "sandbox",
  MIDTRANS_SERVER_KEY: "",
  MIDTRANS_CLIENT_KEY: "",
});

async function seedUser(prefix: string) {
  const conn = createDatabase(getTestDatabaseUrl());
  const id = randomUUID();
  createdUserIds.push(id);
  const [user] = await conn.db
    .insert(users)
    .values({
      id,
      name: "Payment Test User",
      email: `${prefix}-${id.slice(0, 8)}@example.test`,
      emailVerified: true,
    })
    .returning();
  await conn.pool.end();
  if (!user) throw new Error("Failed to seed payment test user");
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

describe("Midtrans Snap checkout, webhook verification, and payment reconciliation", () => {
  it("fails closed when Midtrans is unconfigured and enforces authoritative catalog pricing + idempotency", async () => {
    const user = await seedUser("checkout");
    const conn = createDatabase(getTestDatabaseUrl());
    try {
      await ensureUserBillingInitialized(conn.db, user.id);

      await expect(
        createPlanCheckout({
          db: conn.db,
          userId: user.id,
          targetPlan: "pro",
          midtransConfig: UNCONFIGURED,
          midtransClient: createMidtransClient(UNCONFIGURED),
          baseUrl: "http://localhost:3000",
        }),
      ).rejects.toMatchObject({ code: "PAYMENT_UNAVAILABLE", status: 503 });

      let snapCalls = 0;
      const capturedBodies: Array<Record<string, unknown>> = [];
      const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        snapCalls += 1;
        capturedBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        expect(url).toBe("https://app.sandbox.midtrans.com/snap/v1/transactions");
        return Response.json({
          token: `snap-token-${snapCalls}`,
          redirect_url: `https://app.sandbox.midtrans.com/snap/v4/vtweb/${snapCalls}`,
        });
      }) as typeof fetch;

      const client = createMidtransClient(SANDBOX_CONFIG, mockFetch);
      const idemKey = "checkout-idem-key-1234567890";
      const first = await createPlanCheckout({
        db: conn.db,
        userId: user.id,
        targetPlan: "pro",
        idempotencyKey: idemKey,
        midtransConfig: SANDBOX_CONFIG,
        midtransClient: client,
        baseUrl: "https://app.crawlsel.test",
      });
      expect(first.reused).toBe(false);
      expect(first.order.amountIdr).toBe(49_000);
      expect(first.order.status).toBe("pending");
      expect(snapCalls).toBe(1);
      expect(capturedBodies[0]).toMatchObject({
        transaction_details: { order_id: first.order.orderId, gross_amount: 49_000 },
        credit_card: { secure: true },
      });

      // Same idempotency key or reopening pending Pro returns existing order without hitting Snap again
      const replay = await createPlanCheckout({
        db: conn.db,
        userId: user.id,
        targetPlan: "pro",
        idempotencyKey: idemKey,
        midtransConfig: SANDBOX_CONFIG,
        midtransClient: client,
        baseUrl: "https://app.crawlsel.test",
      });
      expect(replay.reused).toBe(true);
      expect(replay.order.orderId).toBe(first.order.orderId);
      expect(snapCalls).toBe(1);

      // Starting checkout for a different plan while Pro checkout is pending rejects clearly
      await expect(
        createPlanCheckout({
          db: conn.db,
          userId: user.id,
          targetPlan: "max",
          midtransConfig: SANDBOX_CONFIG,
          midtransClient: client,
          baseUrl: "https://app.crawlsel.test",
        }),
      ).rejects.toMatchObject({ code: "PENDING_CHECKOUT_EXISTS", status: 409 });
    } finally {
      await conn.pool.end();
    }
  });

  it("verifies webhook signatures, handles fraud/amount mismatches, deduplicates replays, and flags reversals safely", async () => {
    const user = await seedUser("webhook");
    const stranger = await seedUser("stranger");
    const conn = createDatabase(getTestDatabaseUrl());
    try {
      await ensureUserBillingInitialized(conn.db, user.id);
      const client = createMidtransClient(SANDBOX_CONFIG, (async () =>
        Response.json({
          token: "snap-webhook-tok",
          redirect_url: "https://app.sandbox.midtrans.com/snap/v4/vtweb/hook",
        })) as typeof fetch);

      const { order } = await createPlanCheckout({
        db: conn.db,
        userId: user.id,
        targetPlan: "pro",
        midtransConfig: SANDBOX_CONFIG,
        midtransClient: client,
        baseUrl: "http://localhost:3000",
      });

      // Invalid SHA-512 signature must fail closed without touching order
      await expect(
        applyProviderPaymentEvent(conn.db, {
          midtransConfig: SANDBOX_CONFIG,
          event: {
            source: "webhook",
            orderId: order.orderId,
            statusCode: "200",
            grossAmountRaw: "49000.00",
            transactionStatus: "settlement",
            signatureKey: "0".repeat(128),
          },
        }),
      ).rejects.toMatchObject({ code: "INVALID_SIGNATURE", status: 401 });

      // Valid signature but tampered amount flags pending_review without activating Pro
      const badAmountSig = computeMidtransSignature({
        orderId: order.orderId,
        statusCode: "200",
        grossAmountRaw: "1000.00",
        serverKey: SANDBOX_CONFIG.serverKey,
      });
      const mismatch = await applyProviderPaymentEvent(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        event: {
          source: "webhook",
          orderId: order.orderId,
          statusCode: "200",
          grossAmountRaw: "1000.00",
          transactionStatus: "settlement",
          transactionId: "tx-mismatch",
          signatureKey: badAmountSig,
        },
      });
      expect(mismatch.outcome).toBe("rejected");
      expect(mismatch.order.status).toBe("pending");
      expect(mismatch.order.reconciliationStatus).toBe("pending_review");

      // Fraud challenge (capture + challenge) keeps pending & never grants Pro
      const challengeSig = computeMidtransSignature({
        orderId: order.orderId,
        statusCode: "201",
        grossAmountRaw: "49000.00",
        serverKey: SANDBOX_CONFIG.serverKey,
      });
      const challenge = await applyProviderPaymentEvent(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        event: {
          source: "webhook",
          orderId: order.orderId,
          statusCode: "201",
          grossAmountRaw: "49000.00",
          transactionStatus: "capture",
          fraudStatus: "challenge",
          transactionId: "tx-challenge",
          paymentType: "credit_card",
          signatureKey: challengeSig,
        },
      });
      expect(challenge.order.status).toBe("pending");
      expect(challenge.order.reconciliationStatus).toBe("pending_review");

      // Valid settlement webhook using exact raw "49000.00" activates Pro once
      const paidSig = computeMidtransSignature({
        orderId: order.orderId,
        statusCode: "200",
        grossAmountRaw: "49000.00",
        serverKey: SANDBOX_CONFIG.serverKey,
      });
      const paid = await applyProviderPaymentEvent(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        event: {
          source: "webhook",
          orderId: order.orderId,
          statusCode: "200",
          grossAmountRaw: "49000.00",
          transactionStatus: "settlement",
          fraudStatus: "accept",
          transactionId: "tx-paid-1",
          paymentType: "qris",
          signatureKey: paidSig,
        },
      });
      expect(paid.outcome).toBe("applied");
      expect(paid.order.status).toBe("paid");

      // Duplicate webhook replay is idempotent (no duplicate credits)
      const dup = await applyProviderPaymentEvent(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        event: {
          source: "webhook",
          orderId: order.orderId,
          statusCode: "200",
          grossAmountRaw: "49000.00",
          transactionStatus: "settlement",
          fraudStatus: "accept",
          transactionId: "tx-paid-1",
          paymentType: "qris",
          signatureKey: paidSig,
        },
      });
      expect(dup.outcome).toBe("duplicate");

      // Out-of-order pending webhook must never revert paid order
      const latePendingSig = computeMidtransSignature({
        orderId: order.orderId,
        statusCode: "201",
        grossAmountRaw: "49000.00",
        serverKey: SANDBOX_CONFIG.serverKey,
      });
      const outOfOrder = await applyProviderPaymentEvent(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        event: {
          source: "webhook",
          orderId: order.orderId,
          statusCode: "201",
          grossAmountRaw: "49000.00",
          transactionStatus: "pending",
          transactionId: "tx-pending-late",
          signatureKey: latePendingSig,
        },
      });
      expect(outOfOrder.outcome).toBe("ignored_out_of_order");
      expect(outOfOrder.order.status).toBe("paid");

      // Foreign user cannot sync another user's order
      await expect(
        syncPaymentOrderStatus({
          db: conn.db,
          orderId: order.orderId,
          userId: stranger.id,
          source: "status_sync",
          midtransConfig: SANDBOX_CONFIG,
          midtransClient: client,
        }),
      ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", status: 404 });

      // Chargeback reversal flags pending_review without creating negative credits
      const chargebackSig = computeMidtransSignature({
        orderId: order.orderId,
        statusCode: "200",
        grossAmountRaw: "49000.00",
        serverKey: SANDBOX_CONFIG.serverKey,
      });
      const reversed = await applyProviderPaymentEvent(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        event: {
          source: "webhook",
          orderId: order.orderId,
          statusCode: "200",
          grossAmountRaw: "49000.00",
          transactionStatus: "chargeback",
          transactionId: "tx-cb-1",
          signatureKey: chargebackSig,
        },
      });
      expect(reversed.outcome).toBe("reversal_flagged");
      expect(reversed.order.status).toBe("chargeback");
      expect(reversed.order.reconciliationStatus).toBe("pending_review");

      const [active] = await conn.db
        .select()
        .from(billingPeriods)
        .where(and(eq(billingPeriods.userId, user.id), eq(billingPeriods.status, "active")));
      if (!active) throw new Error("Expected active period");
      expect(active.plan).toBe("pro");
      expect(availableCreditsOf(active)).toBeGreaterThanOrEqual(0);

      const events = await conn.db
        .select()
        .from(paymentEvents)
        .where(eq(paymentEvents.orderId, order.orderId));
      expect(events.length).toBeGreaterThanOrEqual(5);
    } finally {
      await conn.pool.end();
    }
  });

  it("handles 404 not_started status lookup and worker reconciliation recovery cleanly", async () => {
    const user = await seedUser("reconcile");
    const conn = createDatabase(getTestDatabaseUrl());
    try {
      await ensureUserBillingInitialized(conn.db, user.id);

      let mode: "404" | "settled" = "404";
      const mockClient = createMidtransClient(SANDBOX_CONFIG, (async (input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/snap/v1/transactions")) {
          return Response.json({
            token: "snap-rec-tok",
            redirect_url: "https://app.sandbox.midtrans.com/snap/v4/vtweb/rec",
          });
        }
        if (mode === "404") {
          return Response.json(
            { status_code: "404", status_message: "Transaction doesn't exist." },
            { status: 404 },
          );
        }
        const matchOrder = url.match(/\/v2\/([^/]+)\/status/)?.[1] ?? "";
        return Response.json({
          order_id: decodeURIComponent(matchOrder),
          status_code: "200",
          gross_amount: "129000.00",
          currency: "IDR",
          transaction_status: "settlement",
          transaction_id: "tx-rec-max",
          payment_type: "bank_transfer",
        });
      }) as typeof fetch);

      const { order } = await createPlanCheckout({
        db: conn.db,
        userId: user.id,
        targetPlan: "max",
        midtransConfig: SANDBOX_CONFIG,
        midtransClient: mockClient,
        baseUrl: "http://localhost:3000",
      });

      const notStarted = await syncPaymentOrderStatus({
        db: conn.db,
        orderId: order.orderId,
        userId: user.id,
        source: "status_sync",
        midtransConfig: SANDBOX_CONFIG,
        midtransClient: mockClient,
      });
      expect(notStarted.status).toBe("pending");

      // Advance updatedAt past cutoff and flip mock Core API to settled -> worker sweep activates Max
      mode = "settled";
      await conn.db
        .update(paymentOrders)
        .set({ updatedAt: new Date(Date.now() - 120_000) })
        .where(eq(paymentOrders.orderId, order.orderId));

      const sweep = await reconcilePendingPayments(conn.db, {
        midtransConfig: SANDBOX_CONFIG,
        midtransClient: mockClient,
      });
      expect(sweep.checked).toBeGreaterThanOrEqual(1);

      const [updated] = await conn.db
        .select()
        .from(paymentOrders)
        .where(eq(paymentOrders.orderId, order.orderId));
      expect(updated?.status).toBe("paid");
      expect(updated?.activatedPeriodId).toBeTruthy();
    } finally {
      await conn.pool.end();
    }
  });
});
