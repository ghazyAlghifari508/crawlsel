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
import { getPublicPricingCatalog } from "~/features/billing/catalog";
import { PricingSection } from "~/features/billing/components/pricing-section";
import { resolvePlanEligibility } from "~/features/billing/services/subscriptions";
import type { PricingPageData, WorkspaceBillingSnapshot } from "~/features/billing/types";
import { COMPOSER_ACTION_LABELS } from "~/features/scrape/components/composer/composer-config";
import { WorkspaceForm } from "~/features/scrape/components/workspace/workspace-form";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";

afterEach(cleanup);

function renderWithRouter(ui: ReactNode, initialEntry = "/pricing") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const pricingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/pricing",
    component: () => <>{ui}</>,
  });
  const accountRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/account",
    component: () => <>{ui}</>,
  });
  const signInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/sign-in",
    component: () => <>{ui}</>,
  });
  const scrapeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape",
    component: () => <>{ui}</>,
  });
  const historyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/history",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      pricingRoute,
      accountRoute,
      signInRoute,
      scrapeRoute,
      historyRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

function makePricingData(overrides: Partial<PricingPageData> = {}): PricingPageData {
  const catalog = getPublicPricingCatalog();
  return {
    catalog,
    payments: {
      configured: false,
      environment: "sandbox",
      clientKey: null,
      snapJsUrl: null,
    },
    billing: null,
    ...overrides,
  };
}

describe("PricingSection and workspace billing experience", () => {
  it("renders authoritative plans, disclosures, and preserves /pricing return on sign-in when unauthenticated", async () => {
    renderWithRouter(<PricingSection data={makePricingData()} />);

    expect(await screen.findByText("Rp0")).toBeDefined();
    expect(screen.getByText("Rp49,000")).toBeDefined();
    expect(screen.getByText("Rp129,000")).toBeDefined();
    expect(screen.getByText("Free forever")).toBeDefined();
    expect(screen.getAllByText("Billed monthly")).toHaveLength(2);

    const proLink = screen.getByRole("link", { name: /Sign in to choose Pro/i });
    expect(proLink.getAttribute("href")).toBe("/sign-in?next=%2Fpricing");
  });

  it("switches all paid plans to the annual preview and disables annual checkout", async () => {
    renderWithRouter(<PricingSection data={makePricingData()} />);

    fireEvent.click(await screen.findByRole("radio", { name: /Yearly/i }));

    expect(screen.getByText("Rp39,200")).toBeDefined();
    expect(screen.getByText("Rp103,200")).toBeDefined();
    expect(screen.getByText("Rp470,400 yearly estimate")).toBeDefined();
    expect(screen.getByText("Rp1,238,400 yearly estimate")).toBeDefined();
    expect(screen.getByText("Save Rp117,600 per year")).toBeDefined();
    expect(screen.getByText("Save Rp309,600 per year")).toBeDefined();
    expect(screen.getByText("Rp0")).toBeDefined();
    expect(screen.getByText("Free forever")).toBeDefined();

    const annualButtons = screen.getAllByRole("button", { name: "Yearly coming soon" });
    expect(annualButtons).toHaveLength(2);
    for (const button of annualButtons) {
      expect(button.hasAttribute("disabled")).toBe(true);
    }
  });

  it("shows honest unavailable checkout notice without fake actions when Midtrans is not configured", async () => {
    const catalog = getPublicPricingCatalog();
    const freePlan = catalog.plans[0];
    if (!freePlan) throw new Error("Expected free catalog entry");

    renderWithRouter(
      <PricingSection
        data={makePricingData({
          billing: {
            currentPlan: "free",
            planCatalog: freePlan,
            activePeriod: {
              id: "p1",
              plan: "free",
              planName: "Free",
              status: "active",
              periodStart: "2026-04-01T00:00:00.000Z",
              periodEnd: "2026-05-01T00:00:00.000Z",
              allocatedCredits: 50,
              adjustedCredits: 0,
              consumedCredits: 10,
              reservedCredits: 0,
              availableCredits: 40,
              concurrentJobsLimit: 1,
              maxPagesPerCrawl: 10,
              priceIdrSnapshot: 0,
              allocationGrantedAt: "2026-04-01T00:00:00.000Z",
            },
            scheduledPeriod: null,
            activeJobsCount: 0,
            pendingCheckoutOrderId: null,
            eligibility: resolvePlanEligibility({
              activePlan: "free",
              scheduledPlan: null,
              pendingOrder: null,
            }),
          },
        })}
      />,
    );

    expect(await screen.findByRole("heading", { name: "Free" })).toBeDefined();
    const unavailableBtns = screen.getAllByRole("button", { name: "Checkout unavailable" });
    expect(unavailableBtns).toHaveLength(2);
    expect(unavailableBtns[0]?.hasAttribute("disabled")).toBe(true);
  });

  it("shows workspace credit balance, dynamic crawl estimate, and preserves URL input on 402 insufficient credits", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      Response.json(
        { error: "Insufficient credits: requires 5 credits.", code: "INSUFFICIENT_CREDITS" },
        { status: 402 },
      ),
    ) as typeof fetch;

    const billing: WorkspaceBillingSnapshot = {
      plan: "free",
      planName: "Free",
      availableCredits: 3,
      allocatedCredits: 50,
      effectiveAllocatedCredits: 50,
      planChangeAvailable: true,
      reservedCredits: 0,
      consumedCredits: 47,
      concurrentJobsLimit: 1,
      maxPagesPerCrawl: 10,
      activeJobsCount: 0,
      periodEnd: "2026-05-01T00:00:00.000Z",
    };

    try {
      renderWithRouter(
        <WorkspaceForm
          mode="design"
          groups={ADVANCED_PARAMETER_GROUPS.design}
          available={true}
          maxDesignViews={4}
          billing={billing}
        />,
        "/scrape",
      );

      expect(await screen.findByText("5 credits")).toBeDefined();

      const input = screen.getByLabelText("Website URL") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "example.com/design" } });
      fireEvent.click(screen.getByRole("button", { name: COMPOSER_ACTION_LABELS.design }));

      expect(await screen.findByText(/Insufficient credits/i)).toBeDefined();
      expect(screen.getByRole("link", { name: "View plans" }).getAttribute("href")).toBe(
        "/pricing",
      );
      expect(input.value).toBe("example.com/design");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
