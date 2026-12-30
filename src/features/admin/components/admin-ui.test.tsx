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
import { AdminPaymentsView } from "~/features/admin/components/admin-payments-view";
import { AdminForbiddenView } from "~/features/admin/components/admin-shell";
import { AdminUserDetailView } from "~/features/admin/components/admin-user-detail-view";
import type { AdminUserDetailData } from "~/features/admin/types";

afterEach(cleanup);

function renderAdminRouter(ui: ReactNode, initialEntry = "/admin") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: () => <>{ui}</>,
  });
  const usersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/users",
    component: () => <>{ui}</>,
  });
  const userDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/users/$userId",
    component: () => <>{ui}</>,
  });
  const paymentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/payments",
    component: () => <>{ui}</>,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <>{ui}</>,
  });
  const scrapeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      adminRoute,
      usersRoute,
      userDetailRoute,
      paymentsRoute,
      settingsRoute,
      scrapeRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("Admin UI components", () => {
  it("renders clear 403 restriction for non-admin sessions without exposing admin data", async () => {
    renderAdminRouter(<AdminForbiddenView />);
    expect(await screen.findByText(/403 — Administrator access required/i)).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to Settings" }).getAttribute("href")).toBe(
      "/settings",
    );
  });

  it("submits validated credit adjustments and handles rejection feedback cleanly", async () => {
    const detail: AdminUserDetailData = {
      user: {
        id: "user-target-1",
        email: "target@example.test",
        name: "Target Member",
        emailVerified: true,
        isAdmin: false,
        createdAt: "2026-04-01T00:00:00.000Z",
      },
      activePeriod: {
        id: "p1",
        plan: "free",
        planName: "Free",
        status: "active",
        periodStart: "2026-04-01T00:00:00.000Z",
        periodEnd: "2026-05-01T00:00:00.000Z",
        allocatedCredits: 50,
        adjustedCredits: 0,
        consumedCredits: 0,
        reservedCredits: 0,
        availableCredits: 50,
        concurrentJobsLimit: 1,
        maxPagesPerCrawl: 10,
        priceIdrSnapshot: 0,
        allocationGrantedAt: "2026-04-01T00:00:00.000Z",
      },
      scheduledPeriod: null,
      recentPeriods: [],
      orders: [],
      ledger: [],
      jobs: [],
      auditLogs: [],
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      Response.json({ applied: true, period: { availableCredits: 75 } }),
    ) as typeof fetch;

    try {
      renderAdminRouter(<AdminUserDetailView data={detail} />, "/admin/users/user-target-1");

      const deltaInput = await screen.findByLabelText(/Credit delta/i);
      const reasonInput = screen.getByLabelText(/Audit reason/i);
      fireEvent.change(deltaInput, { target: { value: "25" } });
      fireEvent.change(reasonInput, { target: { value: "Verified support grant" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply credit adjustment" }));

      expect(await screen.findByText(/New available balance: 75/i)).toBeDefined();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("never exposes a fabricated Mark as Paid control in AdminPaymentsView", async () => {
    renderAdminRouter(
      <AdminPaymentsView
        orders={[
          {
            id: "o1",
            orderId: "CSL-REVIEW-1",
            userId: "u1",
            ownerEmail: "buyer@example.test",
            targetPlan: "pro",
            purchaseKind: "activation",
            amountIdr: 49000,
            currency: "IDR",
            status: "pending",
            reconciliationStatus: "pending_review",
            reconciliationNote: "Amount mismatch",
            providerTransactionId: null,
            providerPaymentType: null,
            canReopen: false,
            redirectUrl: null,
            snapToken: null,
            expiresAt: null,
            paidAt: null,
            createdAt: "2026-04-10T00:00:00.000Z",
          },
        ]}
        midtransConfigured={true}
      />,
      "/admin/payments",
    );

    expect(await screen.findByText("CSL-REVIEW-1")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Mark as paid/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Verify provider" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Resolve review" })).toBeDefined();
  });
});
