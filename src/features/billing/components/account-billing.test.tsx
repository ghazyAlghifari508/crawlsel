// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountView } from "~/features/auth/components/account-view";
import { getPublicPricingCatalog } from "~/features/billing/catalog";
import { resolvePlanEligibility } from "~/features/billing/services/subscriptions";
import type { AccountBillingData } from "~/features/billing/types";

afterEach(cleanup);

function renderAccountRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const accountRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/account",
    component: () => <>{ui}</>,
  });
  const pricingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/pricing",
    component: () => <>{ui}</>,
  });
  const historyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/history",
    component: () => <>{ui}</>,
  });
  const scrapeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape",
    component: () => <>{ui}</>,
  });
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      accountRoute,
      pricingRoute,
      historyRoute,
      scrapeRoute,
      adminRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ["/account"] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeBillingData(overrides: Partial<AccountBillingData> = {}): AccountBillingData {
  const catalog = getPublicPricingCatalog();
  const proPlan = catalog.plans[1];
  if (!proPlan) throw new Error("Expected pro plan catalog entry");

  return {
    isAdmin: false,
    payments: {
      configured: true,
      environment: "sandbox",
      clientKey: "SB-Mid-client-test",
      snapJsUrl: "https://app.sandbox.midtrans.com/snap/snap.js",
    },
    billing: {
      currentPlan: "pro",
      planCatalog: proPlan,
      activePeriod: {
        id: "period-pro",
        plan: "pro",
        planName: "Pro",
        status: "active",
        periodStart: "2026-04-01T00:00:00.000Z",
        periodEnd: "2026-05-01T00:00:00.000Z",
        allocatedCredits: 1000,
        adjustedCredits: 0,
        consumedCredits: 25,
        reservedCredits: 5,
        availableCredits: 970,
        concurrentJobsLimit: 2,
        maxPagesPerCrawl: 30,
        priceIdrSnapshot: 49000,
        allocationGrantedAt: "2026-04-01T00:00:00.000Z",
      },
      scheduledPeriod: {
        id: "period-free-next",
        plan: "pro",
        planName: "Pro",
        status: "scheduled",
        periodStart: "2026-05-01T00:00:00.000Z",
        periodEnd: "2026-06-01T00:00:00.000Z",
        allocatedCredits: 1000,
        adjustedCredits: 0,
        consumedCredits: 0,
        reservedCredits: 0,
        availableCredits: 1000,
        concurrentJobsLimit: 2,
        maxPagesPerCrawl: 30,
        priceIdrSnapshot: 49000,
        allocationGrantedAt: null,
      },
      activeJobsCount: 1,
      pendingCheckoutOrderId: "CSL-PENDING-1",
      eligibility: resolvePlanEligibility({
        activePlan: "pro",
        scheduledPlan: "pro",
        pendingOrder: null,
      }),
    },
    orders: [
      {
        id: "ord-1",
        orderId: "CSL-PENDING-1",
        targetPlan: "pro",
        purchaseKind: "renewal",
        amountIdr: 49000,
        currency: "IDR",
        status: "pending",
        reconciliationStatus: "not_required",
        providerTransactionId: null,
        providerPaymentType: null,
        canReopen: true,
        redirectUrl: "https://app.sandbox.midtrans.com/snap/v4/vtweb/pending",
        snapToken: "snap-tok-pending",
        expiresAt: "2099-01-01T00:00:00.000Z",
        paidAt: null,
        createdAt: "2026-04-15T10:00:00.000Z",
      },
    ],
    ledger: [
      {
        id: "led-1",
        entryType: "allocation",
        amount: 1000,
        availableDelta: 1000,
        reservedDelta: 0,
        consumedDelta: 0,
        reason: "Pro monthly credit allocation",
        billingPeriodId: "period-pro",
        scrapeReference: null,
        scrapeDomain: null,
        scrapeMode: null,
        paymentOrderId: "ord-paid",
        createdAt: "2026-04-01T00:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

describe("Account billing and usage history", () => {
  const account = {
    email: "member@example.test",
    name: "Member",
    emailVerified: true,
    provider: "google" as const,
    createdAt: "2026-01-01T00:00:00.000Z",
  };

  it("displays billing breakdown, scheduled renewal, ledger history, and hides Admin console for non-admins", async () => {
    renderAccountRouter(<AccountView account={account} billingData={makeBillingData()} />);

    expect(await screen.findByText(/970 available/i)).toBeDefined();
    expect(screen.getByText(/Scheduled next period: Pro/i)).toBeDefined();
    expect(screen.getByText(/Pro monthly credit allocation/i)).toBeDefined();
    expect(screen.queryByRole("link", { name: "Admin console" })).toBeNull();
    expect(screen.queryByText(/Cancel auto-renew/i)).toBeNull();
  });

  it("exposes Admin console only when isAdmin is true and supports status verification on pending orders", async () => {
    const data = makeBillingData({ isAdmin: true });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      Response.json({
        order: { ...data.orders[0], status: "paid", canReopen: false },
        billing: data.billing,
      }),
    ) as typeof fetch;

    try {
      renderAccountRouter(<AccountView account={account} billingData={data} />);

      const adminLink = await screen.findByRole("link", { name: "Admin console" });
      expect(adminLink.getAttribute("href")).toBe("/admin");

      const checkBtn = screen.getByRole("button", { name: "Check status" });
      fireEvent.click(checkBtn);
      expect(
        await screen.findByText(/Order CSL-PENDING-1 verified: status is paid/i),
      ).toBeDefined();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
