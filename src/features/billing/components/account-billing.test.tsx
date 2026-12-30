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
import { getPublicPricingCatalog } from "~/features/billing/catalog";
import { loadCreditActivityPage } from "~/features/billing/services/server-fn";
import { resolvePlanEligibility } from "~/features/billing/services/subscriptions";
import type { AccountBillingData, CreditActivityItem } from "~/features/billing/types";
import { BillingView } from "./billing-view";

vi.mock("~/features/billing/services/server-fn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/features/billing/services/server-fn")>()),
  loadCreditActivityPage: vi.fn(),
}));

afterEach(cleanup);

function renderBillingRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <>{ui}</>,
  });
  const pricingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/pricing",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([billingRoute, pricingRoute]),
    history: createMemoryHistory({ initialEntries: ["/billing"] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeActivityItem(overrides: Partial<CreditActivityItem> = {}): CreditActivityItem {
  return {
    id: "op:crawl-1",
    correlated: true,
    kind: "extraction",
    state: "partially_returned",
    occurredAt: "2026-12-29T10:05:00.000Z",
    billingPeriodId: "period-max",
    billingPeriodPlan: "max",
    billingPeriodPaymentBacked: false,
    scrapeMode: "crawl",
    scrapeDomain: "insforge.dev",
    scrapeReference: "scrape-1",
    creditOperationId: "crawl-1",
    operationStatus: "settled",
    reservedCredits: 50,
    consumedCredits: 32,
    returnedCredits: 18,
    openReservedCredits: 0,
    netAvailableDelta: -32,
    finalCreditCost: 32,
    returnedToClosedPeriod: false,
    primaryReason: "Completed crawl",
    paymentOrderId: null,
    entries: [
      {
        id: "e1",
        entryType: "reservation",
        amount: 50,
        availableDelta: -50,
        reservedDelta: 50,
        consumedDelta: 0,
        reason: "Crawl reservation",
        createdAt: "2026-12-29T10:00:00.000Z",
      },
      {
        id: "e2",
        entryType: "consumption",
        amount: 32,
        availableDelta: 0,
        reservedDelta: -32,
        consumedDelta: 32,
        reason: "Completed crawl",
        createdAt: "2026-12-29T10:05:00.000Z",
      },
      {
        id: "e3",
        entryType: "release",
        amount: 18,
        availableDelta: 18,
        reservedDelta: -18,
        consumedDelta: 0,
        reason: "Completed crawl",
        createdAt: "2026-12-29T10:05:00.000Z",
      },
    ],
    ...overrides,
  };
}

function makeBillingData(overrides: Partial<AccountBillingData> = {}): AccountBillingData {
  const proPlan = getPublicPricingCatalog().plans[1];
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
        isPaymentBacked: true,
      },
      scheduledPeriod: {
        id: "period-pro-next",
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
        isPaymentBacked: true,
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
    activity: {
      kind: "ready",
      data: { total: 1, page: 1, pageSize: 10, pageCount: 1, items: [makeActivityItem()] },
    },
    ...overrides,
  };
}

describe("BillingView layout and interactive states", () => {
  it("displays manual Max entitlement honestly, handles zero allocation, and renders compact empty payments", async () => {
    const data = makeBillingData();
    const maxPeriod = {
      ...data.billing.activePeriod,
      plan: "max" as const,
      planName: "Max",
      periodStart: "2026-12-28T00:00:00.000Z",
      periodEnd: "2027-12-28T00:00:00.000Z",
      allocatedCredits: 36000,
      consumedCredits: 40,
      reservedCredits: 0,
      availableCredits: 35960,
      concurrentJobsLimit: 4,
      maxPagesPerCrawl: 50,
      isPaymentBacked: false,
    };
    const { unmount } = renderBillingRouter(
      <BillingView
        data={{
          ...data,
          billing: {
            ...data.billing,
            currentPlan: "max",
            activePeriod: maxPeriod,
            scheduledPeriod: null,
          },
        }}
      />,
    );
    expect(await screen.findByText("35,960")).toBeDefined();
    expect(screen.getByText("/ 36,000")).toBeDefined();
    expect(screen.getByText("40 used")).toBeDefined();
    expect(screen.getByText("0 reserved")).toBeDefined();
    expect(screen.getByText("Manual")).toBeDefined();
    expect(screen.queryByText(/Monthly subscription/i)).toBeNull();
    expect(screen.queryByText(/Yearly subscription/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Manage plan" }).getAttribute("href")).toBe("/pricing");
    expect(screen.queryByRole("link", { name: "Admin console" })).toBeNull();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("36000");
    unmount();

    renderBillingRouter(
      <BillingView
        data={{
          ...data,
          billing: {
            ...data.billing,
            activePeriod: {
              ...maxPeriod,
              allocatedCredits: 0,
              availableCredits: 0,
              consumedCredits: 0,
            },
          },
          orders: {
            kind: "ready",
            data: { total: 0, page: 1, pageSize: 10, pageCount: 0, items: [] },
          },
        }}
      />,
    );
    expect(await screen.findByText("No payments yet")).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("expands transaction details with accurate reservation, consumption, return, and final cost", async () => {
    renderBillingRouter(<BillingView data={makeBillingData()} />);
    const toggle = await screen.findByRole("button", {
      name: "Show details for Website crawl, insforge.dev",
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(panel).not.toBeNull();
    const scoped = within(panel as HTMLElement);
    expect(scoped.getByText("Reserved credits")).toBeDefined();
    expect(scoped.getByText("50")).toBeDefined();
    expect(
      scoped.getByText("32", { selector: ".billing-detail-list__row--total dd" }),
    ).toBeDefined();
    expect(scoped.getByText("18")).toBeDefined();
  });

  it("supports server-side activity pagination, filtering, retry, and filtered empty state", async () => {
    const data = makeBillingData();
    const items = Array.from({ length: 10 }, (_, index) =>
      makeActivityItem({
        id: `op:crawl-${index}`,
        creditOperationId: `crawl-${index}`,
        scrapeDomain: `site-${index}.example`,
      }),
    );
    const loadPage = vi.mocked(loadCreditActivityPage);
    loadPage.mockReset();
    let resolvePending:
      | ((value: Awaited<ReturnType<typeof loadCreditActivityPage>>) => void)
      | undefined;
    loadPage
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePending = resolve;
          }),
      )
      .mockResolvedValueOnce({
        kind: "ready",
        data: {
          items: [makeActivityItem({ id: "op:crawl-last", scrapeDomain: "last-page.example" })],
          total: 11,
          page: 2,
          pageCount: 2,
          pageSize: 10,
        },
      })
      .mockResolvedValueOnce({
        kind: "ready",
        data: { items: [], total: 0, page: 1, pageCount: 0, pageSize: 10 },
      });

    renderBillingRouter(
      <BillingView
        data={{
          ...data,
          activity: {
            kind: "ready",
            data: { items, total: 11, page: 1, pageCount: 2, pageSize: 10 },
          },
        }}
      />,
    );
    const first = await screen.findByText("site-0.example");
    const next = within(
      screen.getByRole("navigation", { name: "Credit activity pages" }),
    ).getByRole("button", { name: "Next page" });
    fireEvent.click(next);
    expect(loadPage).toHaveBeenCalledWith({ data: { page: 2, pageSize: 10, filter: "all" } });
    expect(first.isConnected).toBe(true);
    expect(next.hasAttribute("disabled")).toBe(true);

    resolvePending?.({ kind: "error" });
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("last-page.example")).toBeDefined();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Page 2" }).getAttribute("aria-current")).toBe(
        "page",
      ),
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Filter credit activity" }), {
      target: { value: "adjustments" },
    });
    expect(await screen.findByText("No matching activity")).toBeDefined();
    expect(loadPage).toHaveBeenLastCalledWith({
      data: { page: 1, pageSize: 10, filter: "adjustments" },
    });
  });

  it("supports status verification on pending orders in Payment history", async () => {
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
      renderBillingRouter(<BillingView data={data} />);
      fireEvent.click(await screen.findByRole("button", { name: "Check status" }));
      expect(
        await screen.findByText(/Order CSL-PENDING-1 verified: status is paid/i),
      ).toBeDefined();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
