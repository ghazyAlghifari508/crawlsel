// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPlanDefinition, getPublicPricingCatalog } from "~/features/billing/catalog";
import { resolvePricingPlanAction } from "~/features/billing/pricing-plan-action";
import { loadCreditActivityPage } from "~/features/billing/services/server-fn";
import { resolvePlanEligibility } from "~/features/billing/services/subscriptions";
import type { AccountBillingData } from "~/features/billing/types";
import { checkoutRequestSchema } from "~/features/payments/types";
import { describeCreditActivity } from "./billing-display";
import { BillingView } from "./billing-view";

vi.mock("~/features/billing/services/server-fn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/features/billing/services/server-fn")>()),
  loadCreditActivityPage: vi.fn(),
}));

afterEach(cleanup);

function renderAccountRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const accountRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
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
    history: createMemoryHistory({ initialEntries: ["/billing"] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeBillingData(overrides: Partial<AccountBillingData> = {}): AccountBillingData {
  const catalog = getPublicPricingCatalog();
  const proPlan = catalog.plans[1];
  if (!proPlan) throw new Error("Expected pro plan catalog entry");

  return {
    highlightedOrder: null,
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
    orders: {
      kind: "ready",
      data: {
        total: 1,
        page: 1,
        pageSize: 10,
        pageCount: 1,
        items: [
          {
            id: "ord-1",
            orderId: "CSL-PENDING-1",
            targetPlan: "pro",
            purchaseKind: "renewal",
            amountIdr: 49000,
            currency: "IDR",
            status: "pending",
            reconciliationStatus: "not_required",
            canReopen: true,
            redirectUrl: "https://app.sandbox.midtrans.com/snap/v4/vtweb/pending",
            snapToken: "snap-tok-pending",
            expiresAt: "2099-01-01T00:00:00.000Z",
            paidAt: null,
            createdAt: "2026-04-15T10:00:00.000Z",
          },
        ],
      },
    },
    ledger: {
      kind: "ready",
      data: {
        total: 1,
        page: 1,
        pageSize: 10,
        pageCount: 1,
        items: [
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
      },
    },
    ...overrides,
  };
}

describe("Account billing and usage history", () => {
  it("displays billing breakdown, scheduled renewal, ledger history, and hides Admin console for non-admins", async () => {
    renderAccountRouter(<BillingView data={makeBillingData()} />);

    expect(await screen.findByText(/970 \/ 1,000 credits remaining/i)).toBeDefined();
    expect(screen.getByText(/Scheduled next period: Pro/i)).toBeDefined();
    expect(screen.getByText(/Pro monthly credit allocation/i)).toBeDefined();
    expect(screen.queryByRole("link", { name: "Admin console" })).toBeNull();
    expect(screen.queryByText(/Cancel auto-renew/i)).toBeNull();
  });

  it("keeps plan actions consistent with monthly entitlement and the annual preview guard", () => {
    const data = makeBillingData();
    const billing = {
      ...data.billing,
      scheduledPeriod: null,
      pendingCheckoutOrderId: null,
      eligibility: resolvePlanEligibility({
        activePlan: "pro",
        scheduledPlan: null,
        pendingOrder: null,
      }),
    };
    const pricingData = { billing, payments: data.payments };
    expect(
      resolvePricingPlanAction(getPlanDefinition("pro"), pricingData, "monthly"),
    ).toMatchObject({ kind: "checkout", label: "Renew Pro for next month" });
    expect(
      resolvePricingPlanAction(getPlanDefinition("max"), pricingData, "monthly"),
    ).toMatchObject({ kind: "checkout", label: "Upgrade to Max now" });
    expect(resolvePricingPlanAction(getPlanDefinition("pro"), pricingData, "yearly")).toMatchObject(
      { kind: "unavailable", disabled: true },
    );
    const max = {
      ...billing,
      currentPlan: "max" as const,
      eligibility: resolvePlanEligibility({
        activePlan: "max",
        scheduledPlan: null,
        pendingOrder: null,
      }),
    };
    expect(
      resolvePricingPlanAction(
        getPlanDefinition("max"),
        { ...pricingData, billing: max },
        "monthly",
      ).label,
    ).toBe("Renew Max for next month");
    expect(
      resolvePricingPlanAction(
        getPlanDefinition("pro"),
        { ...pricingData, billing: max },
        "monthly",
      ).label,
    ).toBe("Schedule Pro next period");
  });

  it("rejects an unsupported yearly checkout or client-supplied price at the request boundary", () => {
    expect(checkoutRequestSchema.safeParse({ targetPlan: "pro" }).success).toBe(true);
    expect(
      checkoutRequestSchema.safeParse({ targetPlan: "pro", billingInterval: "yearly" }).success,
    ).toBe(false);
    expect(checkoutRequestSchema.safeParse({ targetPlan: "pro", amountIdr: 1 }).success).toBe(
      false,
    );
  });

  it("describes a reservation, settlement, and release without counting availability twice", () => {
    const data = makeBillingData();
    if (data.ledger.kind !== "ready") throw new Error("Expected ledger fixture");
    const row = data.ledger.data.items[0];
    if (!row) throw new Error("Expected ledger entry");
    const extraction = { ...row, scrapeMode: "crawl" as const };
    expect(
      describeCreditActivity({
        ...extraction,
        entryType: "reservation",
        availableDelta: -10,
        reservedDelta: 10,
        consumedDelta: 0,
      }).credits,
    ).toBe("-10 available");
    expect(
      describeCreditActivity({
        ...extraction,
        entryType: "consumption",
        availableDelta: 0,
        reservedDelta: -6,
        consumedDelta: 6,
      }).credits,
    ).toBe("6 used from reservation");
    expect(
      describeCreditActivity({
        ...extraction,
        entryType: "release",
        availableDelta: 4,
        reservedDelta: -4,
        consumedDelta: 0,
      }).credits,
    ).toBe("+4 available");
  });

  it("keeps the current activity page visible during a bounded request and handles retry", async () => {
    const data = makeBillingData();
    if (data.ledger.kind !== "ready") throw new Error("Expected ledger fixture");
    const row = data.ledger.data.items[0];
    if (!row) throw new Error("Expected ledger entry");
    const items = Array.from({ length: 10 }, (_, index) => ({
      ...row,
      id: `entry-${index}`,
      reason: `First page entry ${index}`,
    }));
    const loadPage = vi.mocked(loadCreditActivityPage);
    loadPage.mockReset();
    let resolveRequest:
      | ((value: Awaited<ReturnType<typeof loadCreditActivityPage>>) => void)
      | undefined;
    loadPage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    loadPage.mockResolvedValueOnce({
      kind: "ready",
      data: {
        items: [{ ...row, id: "last", reason: "Last page entry" }],
        total: 11,
        page: 2,
        pageCount: 2,
        pageSize: 10,
      },
    });
    renderAccountRouter(
      <BillingView
        data={{
          ...data,
          ledger: {
            kind: "ready",
            data: { items, total: 11, page: 1, pageCount: 2, pageSize: 10 },
          },
        }}
      />,
    );
    const first = await screen.findByText("First page entry 0");
    const navigation = screen.getByRole("navigation", { name: "Credit activity pages" });
    const next = within(navigation).getByRole("button", { name: "Next" });
    fireEvent.click(next);
    expect(loadPage).toHaveBeenCalledWith({ data: { page: 2, pageSize: 10 } });
    expect(first.isConnected).toBe(true);
    expect(next.hasAttribute("disabled")).toBe(true);
    resolveRequest?.({ kind: "error" });
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Last page entry")).toBeDefined();
    expect(loadPage).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("First page entry 0")).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Page 2" }).getAttribute("aria-current")).toBe(
        "page",
      ),
    );
  });

  it("supports status verification on pending orders in Billing", async () => {
    const data = makeBillingData();
    if (data.orders.kind !== "ready") throw new Error("Expected ready orders");
    const order = data.orders.data.items[0];
    if (!order) throw new Error("Expected payment order");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      Response.json({
        order: { ...order, status: "paid", canReopen: false },
        billing: data.billing,
      }),
    ) as typeof fetch;

    try {
      renderAccountRouter(<BillingView data={data} />);

      const checkBtn = await screen.findByRole("button", { name: "Check status" });
      fireEvent.click(checkBtn);
      expect(
        await screen.findByText(/Order CSL-PENDING-1 verified: status is paid/i),
      ).toBeDefined();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
