// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarPlan } from "~/components/shell/app-sidebar-plan";
import { getPlanDefinition } from "~/features/billing/catalog";
import { effectiveCreditAllocation } from "~/features/billing/credit-balance";
import { loadCreditActivityPage } from "~/features/billing/services/server-fn";
import { resolvePlanEligibility } from "~/features/billing/services/subscriptions";
import type {
  AccountBillingData,
  CreditActivityItem,
  WorkspaceBillingSnapshot,
} from "~/features/billing/types";
import { BillingView } from "./billing-view";

vi.mock("~/features/billing/services/server-fn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/features/billing/services/server-fn")>()),
  loadCreditActivityPage: vi.fn(),
}));

afterEach(cleanup);

function renderRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <>{ui}</>,
  });
  const pricingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/pricing",
    component: () => <div>Pricing</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([billingRoute, pricingRoute]),
    history: createMemoryHistory({ initialEntries: ["/billing"] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeData(
  plan: "free" | "pro" | "max",
  overrides: Partial<AccountBillingData> = {},
): AccountBillingData {
  const planDef = getPlanDefinition(plan);
  return {
    highlightedOrder: null,
    payments: { configured: false, environment: "sandbox", clientKey: null, snapJsUrl: null },
    billing: {
      currentPlan: plan,
      planCatalog: planDef,
      activePeriod: {
        id: `p-${plan}`,
        plan,
        planName: planDef.name,
        status: "active",
        periodStart: "2026-04-01T00:00:00.000Z",
        periodEnd: "2026-05-01T00:00:00.000Z",
        allocatedCredits: planDef.monthlyCredits,
        adjustedCredits: 0,
        consumedCredits: 0,
        reservedCredits: 0,
        availableCredits: planDef.monthlyCredits,
        concurrentJobsLimit: planDef.entitlements.concurrentJobs,
        maxPagesPerCrawl: planDef.entitlements.maxPagesPerCrawl,
        priceIdrSnapshot: planDef.monthlyPriceIdr,
        allocationGrantedAt: "2026-04-01T00:00:00.000Z",
        isPaymentBacked: plan !== "free",
      },
      scheduledPeriod: null,
      activeJobsCount: plan === "pro" ? 1 : 0,
      pendingCheckoutOrderId: null,
      eligibility: resolvePlanEligibility({
        activePlan: plan,
        scheduledPlan: null,
        pendingOrder: null,
      }),
    },
    orders: {
      kind: "ready",
      data: { total: 0, page: 1, pageSize: 10, pageCount: 0, items: [] },
    },
    activity: {
      kind: "ready",
      data: { total: 0, page: 1, pageSize: 10, pageCount: 0, items: [] },
    },
    ...overrides,
  };
}

const sampleActivity: CreditActivityItem = {
  id: "op:html-1",
  correlated: true,
  kind: "extraction",
  state: "settled",
  occurredAt: "2026-04-02T10:00:00.000Z",
  billingPeriodId: "p-pro",
  billingPeriodPlan: "pro",
  billingPeriodPaymentBacked: true,
  scrapeMode: "html",
  scrapeDomain: "example.com",
  scrapeReference: "s-1",
  creditOperationId: "html-1",
  operationStatus: "settled",
  reservedCredits: 2,
  consumedCredits: 2,
  returnedCredits: 0,
  openReservedCredits: 0,
  netAvailableDelta: -2,
  finalCreditCost: 2,
  returnedToClosedPeriod: false,
  primaryReason: "Completed",
  paymentOrderId: null,
  entries: [],
};

describe("BillingView plan variants, edge states, filter reset, and sidebar consistency", () => {
  it("renders Free, payment-backed Pro, and legacy entitlements accurately", async () => {
    const first = renderRouter(<BillingView data={makeData("free")} />);
    expect(await screen.findByText("Free")).toBeDefined();
    expect(screen.getByText("No charge")).toBeDefined();
    expect(screen.getByText(/Credit period ends/i)).toBeDefined();
    expect(screen.getByRole("link", { name: "Compare plans" }).getAttribute("href")).toBe(
      "/pricing",
    );
    expect(screen.getByText("No credit activity yet")).toBeDefined();
    first.unmount();

    const paidOrders = {
      kind: "ready" as const,
      data: {
        total: 1,
        page: 1,
        pageSize: 10,
        pageCount: 1,
        items: [
          {
            id: "ord-paid",
            orderId: "CSL-PAID-1",
            targetPlan: "pro" as const,
            purchaseKind: "activation" as const,
            amountIdr: 49000,
            currency: "IDR",
            status: "paid" as const,
            reconciliationStatus: "not_required" as const,
            canReopen: false,
            redirectUrl: null,
            snapToken: null,
            expiresAt: null,
            paidAt: "2026-04-01T00:00:00.000Z",
            createdAt: "2026-04-01T00:00:00.000Z",
          },
        ],
      },
    };
    const second = renderRouter(<BillingView data={makeData("pro", { orders: paidOrders })} />);
    expect(await screen.findByText("Billing", { selector: "dt" })).toBeDefined();
    expect(screen.getByText("Monthly")).toBeDefined();
    expect(screen.getByText("Manual")).toBeDefined();
    expect(screen.getByText("1 / 2")).toBeDefined();
    expect(screen.getByText("Rp49,000")).toBeDefined();
    expect(screen.getByText("Paid")).toBeDefined();
    expect(screen.queryByRole("columnheader", { name: "Actions" })).toBeNull();
    second.unmount();

    const legacy = makeData("max");
    legacy.billing.activePeriod.isPaymentBacked = undefined;
    legacy.billing.activePeriod.availableCredits = 150;
    legacy.billing.activePeriod.allocatedCredits = 100;
    renderRouter(<BillingView data={legacy} />);
    expect(
      await screen.findByText("Available balance exceeds the current base allocation."),
    ).toBeDefined();
    expect(screen.queryByText("Monthly")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("resets activity filter and collapses details when parent initial data refreshes and supports Clear filter", async () => {
    const loadPage = vi.mocked(loadCreditActivityPage);
    loadPage.mockReset();
    loadPage
      .mockResolvedValueOnce({
        kind: "ready",
        data: { items: [], total: 0, page: 1, pageCount: 0, pageSize: 10 },
      })
      .mockResolvedValueOnce({
        kind: "ready",
        data: { items: [sampleActivity], total: 1, page: 1, pageCount: 1, pageSize: 10 },
      })
      .mockResolvedValueOnce({
        kind: "ready",
        data: { items: [sampleActivity], total: 1, page: 1, pageCount: 1, pageSize: 10 },
      });

    const initialA = makeData("pro", {
      activity: {
        kind: "ready",
        data: { items: [sampleActivity], total: 1, page: 1, pageCount: 1, pageSize: 10 },
      },
    });
    const initialB = makeData("pro", {
      activity: {
        kind: "ready",
        data: { items: [sampleActivity], total: 1, page: 1, pageCount: 1, pageSize: 10 },
      },
    });

    const rootRoute = createRootRoute({ component: () => <Outlet /> });
    let currentData = initialA;
    const billingRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/billing",
      component: () => <BillingView data={currentData} />,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([billingRoute]),
      history: createMemoryHistory({ initialEntries: ["/billing"] }),
    });
    const view = render(<RouterProvider router={router} />);

    const select = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Filter credit activity",
    });
    fireEvent.change(select, { target: { value: "adjustments" } });
    fireEvent.click(await screen.findByRole("button", { name: "Clear filter" }));
    await waitFor(() => expect(select.value).toBe("all"));

    fireEvent.change(select, { target: { value: "extractions" } });
    await waitFor(() => expect(select.value).toBe("extractions"));
    const toggle = await screen.findByRole("button", {
      name: "Show details for HTML extraction, example.com",
    });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    // Simulate router.invalidate() producing a new initial payload (filter: "all")
    currentData = initialB;
    view.rerender(<RouterProvider router={router} key="refresh" />);
    await waitFor(() => {
      const nextSelect = screen.getByRole<HTMLSelectElement>("combobox", {
        name: "Filter credit activity",
      });
      expect(nextSelect.value).toBe("all");
      expect(
        screen
          .getByRole("button", { name: "Show details for HTML extraction, example.com" })
          .getAttribute("aria-expanded"),
      ).toBe("false");
    });
  });

  it("matches SidebarPlan credit summary numbers with BillingView", async () => {
    const data = makeData("max");
    data.billing.activePeriod.allocatedCredits = 36000;
    data.billing.activePeriod.availableCredits = 35960;
    data.billing.activePeriod.consumedCredits = 40;
    data.billing.activePeriod.isPaymentBacked = false;
    const snapshot: WorkspaceBillingSnapshot = {
      plan: "max",
      planName: "Max",
      availableCredits: data.billing.activePeriod.availableCredits,
      allocatedCredits: data.billing.activePeriod.allocatedCredits,
      effectiveAllocatedCredits: effectiveCreditAllocation(data.billing.activePeriod),
      planChangeAvailable: true,
      reservedCredits: 0,
      consumedCredits: 40,
      concurrentJobsLimit: 4,
      maxPagesPerCrawl: 50,
      activeJobsCount: 0,
      periodEnd: data.billing.activePeriod.periodEnd,
    };
    renderRouter(
      <>
        <SidebarPlan billing={snapshot} rail={false} onNavigate={() => undefined} />
        <BillingView data={data} />
      </>,
    );
    expect(await screen.findByText("35,960 / 36,000 credits remaining")).toBeDefined();
    expect(screen.getByText("35,960")).toBeDefined();
    expect(screen.getByText("/ 36,000")).toBeDefined();
  });
});
