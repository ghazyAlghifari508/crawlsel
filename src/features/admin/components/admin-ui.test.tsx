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
import { AdminJobsView } from "~/features/admin/components/admin-jobs-view";
import { AdminOverviewView } from "~/features/admin/components/admin-overview-view";
import { AdminPaymentsView } from "~/features/admin/components/admin-payments-view";
import { AdminUserDetailView } from "~/features/admin/components/admin-user-detail-view";
import { AdminUsersView } from "~/features/admin/components/admin-users-view";
import type { AdminUserDetailData } from "~/features/admin/types";

afterEach(cleanup);

function renderAdminRouter(ui: ReactNode, initialEntry = "/admin") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routes = [
    createRoute({ getParentRoute: () => rootRoute, path: "/admin", component: () => <>{ui}</> }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/users",
      component: () => <>{ui}</>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/users/$userId",
      component: () => <>{ui}</>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/payments",
      component: () => <>{ui}</>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/jobs",
      component: () => <>{ui}</>,
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeDetailFixture(): AdminUserDetailData {
  return {
    user: {
      id: "user-target-1",
      email: "target@example.test",
      name: "Target Member",
      image: null,
      emailVerified: true,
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
    ordersPage: { items: [], total: 0, page: 1, pageSize: 10, pageCount: 0, hasAny: false },
    ledgerPage: { items: [], total: 0, page: 1, pageSize: 10, pageCount: 0, hasAny: false },
    jobs: [],
    auditLogs: [],
  };
}

describe("Admin UI views", () => {
  it("renders unified Overview metrics strip, zero-safe breakdown, and compact empty activity", async () => {
    renderAdminRouter(
      <AdminOverviewView
        data={{
          totalUsers: 0,
          activePaidSubscriptions: { pro: 0, max: 0 },
          activeFreeSubscriptions: 0,
          totalActiveScrapeJobs: 0,
          totalFailedScrapeJobs24h: 0,
          pendingCheckoutOrders: 0,
          flaggedReconciliationOrders: 0,
          recentAuditLogs: [],
        }}
      />,
    );

    expect(await screen.findByRole("heading", { name: "Overview" })).toBeDefined();
    expect(screen.getByText("Paid-plan users")).toBeDefined();
    expect(screen.getByText("No administrative activity yet.")).toBeDefined();
    expect(screen.getByRole("link", { name: /View payments/i }).getAttribute("href")).toBe(
      "/admin/payments",
    );
  });

  it("renders neutral Users plan text and distinguishes filtered empty from first-time empty", async () => {
    renderAdminRouter(
      <AdminUsersView
        data={{
          items: [
            {
              id: "u-1",
              email: "member@example.test",
              name: "Member One",
              image: null,
              emailVerified: true,
              isAdmin: false,
              createdAt: "2026-04-01T00:00:00.000Z",
              activePlan: "max",
              availableCredits: 2950,
              allocatedCredits: 3000,
              reservedCredits: 20,
              consumedCredits: 30,
              periodEnd: "2026-05-01T00:00:00.000Z",
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
          pageCount: 1,
          hasAny: true,
        }}
      />,
      "/admin/users",
    );

    const usersTable = within(await screen.findByRole("table"));
    expect(usersTable.getByText("Member One")).toBeDefined();
    expect(usersTable.getByText("Max")).toBeDefined();
    expect(usersTable.getByText("2,950")).toBeDefined();
    expect(screen.getByText("1–1 of 1 user")).toBeDefined();

    cleanup();
    renderAdminRouter(
      <AdminUsersView
        data={{ items: [], total: 0, page: 1, pageSize: 10, pageCount: 0, hasAny: true }}
        initialSearch="missing"
      />,
      "/admin/users",
    );
    expect(await screen.findByText("No matching results")).toBeDefined();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeDefined();
  });

  it("requires confirmation before submitting a credit adjustment and respects cancel", async () => {
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.fn(async () =>
      Response.json({ applied: true, period: { availableCredits: 75 } }),
    );
    globalThis.fetch = fetchSpy as typeof fetch;

    try {
      renderAdminRouter(
        <AdminUserDetailView data={makeDetailFixture()} />,
        "/admin/users/user-target-1",
      );

      fireEvent.change(await screen.findByLabelText("Amount"), { target: { value: "25" } });
      fireEvent.change(screen.getByLabelText("Audit reason"), {
        target: { value: "Verified support grant" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Apply credit adjustment" }));

      expect(await screen.findByRole("dialog")).toBeDefined();
      expect(screen.getByText(/50 → 75/)).toBeDefined();
      expect(fetchSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Apply credit adjustment" }));
      fireEvent.click(await screen.findByRole("button", { name: "Confirm adjustment" }));
      expect(await screen.findByText(/New available balance: 75/i)).toBeDefined();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("shows Payments empty state and opens inspection dialog without Mark as paid", async () => {
    renderAdminRouter(
      <AdminPaymentsView
        data={{ items: [], total: 0, page: 1, pageSize: 10, pageCount: 0, hasAny: false }}
        midtransConfigured={true}
      />,
      "/admin/payments",
    );
    expect(await screen.findByText("No payments yet")).toBeDefined();
    expect(screen.getByText("Payment orders will appear here.")).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Order" })).toBeDefined();

    cleanup();
    renderAdminRouter(
      <AdminPaymentsView
        data={{
          items: [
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
              expiresAt: null,
              paidAt: null,
              createdAt: "2026-04-10T00:00:00.000Z",
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
          pageCount: 1,
          hasAny: true,
        }}
        midtransConfigured={true}
      />,
      "/admin/payments",
    );

    expect(await screen.findByText("CSL-REVIEW-1")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Inspect payment CSL-REVIEW-1" }));
    expect(await screen.findByRole("dialog")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Mark as paid/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Verify provider" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Resolve review" })).toBeDefined();
    expect(screen.getByText("Amount mismatch")).toBeDefined();
    fireEvent.change(screen.getByLabelText("Audit reason"), { target: { value: "no" } });
    fireEvent.click(screen.getByRole("button", { name: "Resolve review" }));
    expect(
      await screen.findByText(/Enter an audit reason of at least 4 characters/i),
    ).toBeDefined();
  });

  it("shows Extraction jobs metadata popover and read-only detail dialog without artifacts", async () => {
    renderAdminRouter(
      <AdminJobsView
        data={{
          items: [
            {
              id: "job-1",
              userId: "u1",
              ownerEmail: "owner@example.test",
              sourceUrl: "https://insforge.dev/docs",
              domain: "insforge.dev",
              mode: "crawl",
              status: "failed",
              errorDetail: "TIMEOUT_NAVIGATION",
              createdAt: "2026-12-29T21:00:00.000Z",
              updatedAt: "2026-12-29T21:29:00.000Z",
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
          pageCount: 1,
          hasAny: true,
        }}
      />,
      "/admin/jobs",
    );

    const jobsTable = within(await screen.findByRole("table"));
    expect(jobsTable.getByText("insforge.dev")).toBeDefined();
    expect(jobsTable.getByText("Crawl")).toBeDefined();
    expect(jobsTable.getByText("TIMEOUT_NAVIGATION")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Operational metadata information" }));
    await waitFor(() =>
      expect(screen.getByText(/without exposing private extracted content/i)).toBeDefined(),
    );

    fireEvent.click(screen.getByRole("button", { name: "View job details for insforge.dev" }));
    expect(await screen.findByRole("heading", { name: "Job details" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /download/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
  });
});
