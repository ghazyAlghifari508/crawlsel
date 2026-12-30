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
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider, SidebarTrigger } from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { copy } from "~/config/copy";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { AccountMenu } from "./account-menu";
import { AppSidebar, resolveActiveNav } from "./app-sidebar";
import { SidebarPlan } from "./app-sidebar-plan";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function renderInRouter(ui: React.ReactNode, initialPath = "/scrape") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routes = [
    createRoute({ getParentRoute: () => rootRoute, path: "/scrape", component: () => <>{ui}</> }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/scrape/history",
      component: () => <div>History page</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/inspiration",
      component: () => <div>Inspiration page</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings",
      component: () => <div>Settings page</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/billing",
      component: () => <div>Billing page</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/pricing",
      component: () => <div>Pricing page</div>,
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  return render(<RouterProvider router={router} />);
}

const maxBilling: WorkspaceBillingSnapshot = {
  plan: "max",
  planName: "Max",
  availableCredits: 35960,
  allocatedCredits: 36000,
  effectiveAllocatedCredits: 36000,
  planChangeAvailable: true,
  reservedCredits: 0,
  consumedCredits: 40,
  concurrentJobsLimit: 4,
  maxPagesPerCrawl: 50,
  activeJobsCount: 0,
  periodEnd: "2027-12-28T00:00:00.000Z",
};

describe("Sidebar navigation, plan summary, mobile drawer, and rail AccountMenu", () => {
  it("resolves active navigation keys across workspace routes", () => {
    expect(resolveActiveNav("/scrape")).toBe("extract");
    expect(resolveActiveNav("/scrape/job-1")).toBe("extract");
    expect(resolveActiveNav("/scrape/history")).toBe("history");
    expect(resolveActiveNav("/scrape/history/more")).toBe("history");
    expect(resolveActiveNav("/inspiration")).toBe("inspiration");
    expect(resolveActiveNav("/inspiration/demo")).toBe("inspiration");
    expect(resolveActiveNav("/billing")).toBeUndefined();
  });

  it("renders SidebarPlan summary expanded and via Coins popover in rail mode", async () => {
    const expanded = renderInRouter(
      <SidebarPlan billing={maxBilling} rail={false} onNavigate={() => undefined} />,
    );
    expect(await screen.findByText("35,960 / 36,000 credits remaining")).toBeDefined();
    expect(screen.getByRole("link", { name: copy.shell.managePlan }).getAttribute("href")).toBe(
      "/billing",
    );
    expanded.unmount();

    renderInRouter(<SidebarPlan billing={maxBilling} rail={true} onNavigate={() => undefined} />);
    const trigger = await screen.findByRole("button", {
      name: /35,960 \/ 36,000 credits remaining/,
    });
    fireEvent.click(trigger);
    expect(await screen.findByRole("link", { name: copy.shell.managePlan })).toBeDefined();
  });

  it("opens and displays AccountMenu in collapsed rail mode with long email and handles successful Sign out", async () => {
    const longEmail = "very.long.account.address.for.wrapping.verification@example.test";
    const onSignOut = vi.fn(async () => ({ ok: true }));
    renderInRouter(
      <AccountMenu
        session={{ id: "u-rail", email: longEmail }}
        rail={true}
        onSignOut={onSignOut}
      />,
    );

    const trigger = await screen.findByRole("button", {
      name: `${copy.navigation.accountMenuLabel}: ${longEmail}`,
    });
    expect(trigger.getAttribute("title")).toBeNull();
    fireEvent.click(trigger);

    const menu = await screen.findByRole("menu", { name: copy.navigation.accountMenuLabel });
    expect(screen.getByTitle(longEmail).textContent).toBe(longEmail);
    expect(screen.queryByRole("menuitem", { name: copy.navigation.history })).toBeNull();
    expect(menu.querySelectorAll('[role="group"]')).toHaveLength(2);
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(1);

    fireEvent.click(screen.getByRole("menuitem", { name: copy.navigation.signOut }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("opens the mobile sidebar drawer when viewport is below breakpoint", async () => {
    const originalMatchMedia = window.matchMedia;
    const proto = HTMLDialogElement.prototype;
    const origShowModal = proto.showModal;
    const origClose = proto.close;
    const origScrollIntoView = Element.prototype.scrollIntoView;
    proto.showModal = function showModalMock(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    proto.close = function closeMock(this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
    Element.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as typeof window.matchMedia;
    try {
      renderInRouter(
        <SidebarProvider storageKey="mobile-drawer-test" mobileBelow={1024}>
          <SidebarTrigger label="Open navigation" />
          <AppSidebar
            session={{ id: "u-mob", email: "mobile@example.test" }}
            billing={maxBilling}
            recent={[]}
            onNavigate={() => undefined}
            onNewExtraction={() => undefined}
            onSignOut={async () => ({ ok: true })}
          />
        </SidebarProvider>,
      );
      const trigger = await screen.findByRole("button", { name: "Open navigation" });
      fireEvent.click(trigger);
      expect(await screen.findByRole("button", { name: copy.shell.newExtraction })).toBeDefined();
      expect(screen.getByRole("link", { name: copy.shell.extract })).toBeDefined();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      window.matchMedia = originalMatchMedia;
      proto.showModal = origShowModal;
      proto.close = origClose;
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });
});
