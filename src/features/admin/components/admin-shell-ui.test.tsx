// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SidebarProvider } from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { adminAccountInitials } from "~/features/admin/components/admin-format";
import { resolveAdminBreadcrumbs } from "~/features/admin/components/admin-header";
import { AdminForbiddenView, AdminShell } from "~/features/admin/components/admin-shell";
import { AdminSidebar, resolveAdminActiveNav } from "~/features/admin/components/admin-sidebar";
import { buildPaginationItems } from "~/lib/pagination";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function renderShellRouter(ui: ReactNode, initialEntry = "/admin") {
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
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/templates",
      component: () => <>{ui}</>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings",
      component: () => <div>Settings</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/scrape",
      component: () => <div>Workspace</div>,
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("admin shell helpers", () => {
  it("keeps Users active on nested user detail routes", () => {
    expect(resolveAdminActiveNav("/admin")).toBe("overview");
    expect(resolveAdminActiveNav("/admin/users")).toBe("users");
    expect(resolveAdminActiveNav("/admin/users/user-123")).toBe("users");
    expect(resolveAdminActiveNav("/admin/payments")).toBe("payments");
    expect(resolveAdminActiveNav("/admin/jobs")).toBe("jobs");
    expect(resolveAdminActiveNav("/admin/templates")).toBe("templates");
    expect(resolveAdminActiveNav("/admin/templates/new")).toBe("templates");
    expect(resolveAdminActiveNav("/admin/templates/t-1/edit")).toBe("templates");
  });

  it("builds accurate breadcrumbs for top-level and nested admin routes", () => {
    expect(resolveAdminBreadcrumbs("/admin")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Overview" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/users/user-123")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Users", to: "/admin/users" },
      { label: "Account details" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/payments")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Payments" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/jobs")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Extraction jobs" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/templates")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Templates" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/templates/new")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "New template" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/templates/t-1/edit")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Edit template" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/templates/t-1/review")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Review design" },
    ]);
    expect(resolveAdminBreadcrumbs("/admin/templates/t-1/preview")).toEqual([
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Preview" },
    ]);
  });

  it("builds compact pagination items with ellipses for large page counts", () => {
    expect(buildPaginationItems(1, 3)).toEqual([1, 2, 3]);
    expect(buildPaginationItems(1, 8)).toEqual([1, 2, "ellipsis-end", 8]);
    expect(buildPaginationItems(4, 8)).toEqual([1, "ellipsis-start", 3, 4, 5, "ellipsis-end", 8]);
    expect(buildPaginationItems(8, 8)).toEqual([1, "ellipsis-start", 7, 8]);
  });

  it("derives fallback initials from real account name or email", () => {
    expect(adminAccountInitials("Jane Doe", "jane@example.test")).toBe("JD");
    expect(adminAccountInitials("", "alex.morgan@example.test")).toBe("AM");
    expect(adminAccountInitials("", "ops@example.test")).toBe("O");
  });
});

describe("AdminShell and forbidden boundary", () => {
  it("renders dedicated 403 restriction without public navbar or admin navigation", async () => {
    renderShellRouter(<AdminForbiddenView />);
    expect(await screen.findByText(/403 — Administrator access required/i)).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to Settings" }).getAttribute("href")).toBe(
      "/settings",
    );
    expect(screen.queryByRole("navigation", { name: "Admin navigation" })).toBeNull();
    expect(screen.queryByText("Inspiration")).toBeNull();
    expect(screen.queryByText("Pricing")).toBeNull();
  });

  it("renders dedicated admin sidebar without workspace or marketing links", async () => {
    renderShellRouter(
      <AdminShell admin={{ email: "ops@example.test", name: "Ops Owner", image: null }}>
        <div>Inner admin content</div>
      </AdminShell>,
      "/admin/users/u-1",
    );

    expect(await screen.findByText("Inner admin content")).toBeDefined();
    expect(screen.getByText("Administration")).toBeDefined();
    const adminNav = within(screen.getByRole("navigation", { name: "Admin navigation" }));
    expect(adminNav.getByRole("link", { name: "Overview" }).getAttribute("href")).toBe("/admin");
    expect(adminNav.getByRole("link", { name: "Users" }).getAttribute("aria-current")).toBe("page");
    expect(adminNav.getByRole("link", { name: "Payments" }).getAttribute("href")).toBe(
      "/admin/payments",
    );
    expect(adminNav.getByRole("link", { name: "Extraction jobs" }).getAttribute("href")).toBe(
      "/admin/jobs",
    );
    expect(adminNav.getByRole("link", { name: "Templates" }).getAttribute("href")).toBe(
      "/admin/templates",
    );
    expect(screen.getByRole("link", { name: "Back to workspace" }).getAttribute("href")).toBe(
      "/scrape",
    );
    expect(screen.getByText("Ops Owner")).toBeDefined();
    expect(screen.getByText("ops@example.test")).toBeDefined();

    // Workspace and marketing items must not leak into the admin console.
    expect(screen.queryByText("New extraction")).toBeNull();
    expect(screen.queryByText("Manage plan")).toBeNull();
    expect(screen.queryByText("Inspiration")).toBeNull();
    expect(screen.queryByText("Pricing")).toBeNull();
    expect(screen.queryByText("History")).toBeNull();

    // Header breadcrumb reflects nested user detail route.
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumb.textContent).toContain("Admin");
    expect(breadcrumb.textContent).toContain("Users");
    expect(breadcrumb.textContent).toContain("Account details");

    const aside = screen.getByLabelText("Admin sidebar");
    expect(aside.style.width).toBe("248px");

    fireEvent.click(screen.getByRole("button", { name: /Administrator account menu/i }));
    const menu = await screen.findByRole("menu", { name: "Administrator account menu" });
    expect(within(menu).getByRole("menuitem", { name: "Sign out" }).className).not.toContain(
      "text-red-600",
    );
  });

  it("keeps admin rail link names accessible when collapsed to 64px", async () => {
    renderShellRouter(
      <SidebarProvider storageKey="test-admin-sidebar" defaultCollapsed mobileBelow={768}>
        <AdminSidebar
          admin={{ email: "ops@example.test", name: "Ops Owner", image: null }}
          onNavigate={() => undefined}
          onSignOut={async () => ({ ok: true })}
        />
      </SidebarProvider>,
      "/admin",
    );

    const aside = await screen.findByLabelText("Admin sidebar");
    expect(aside.style.width).toBe("64px");
    expect(aside.hasAttribute("data-rail")).toBe(true);
    const adminNav = within(screen.getByRole("navigation", { name: "Admin navigation" }));
    expect(adminNav.getByRole("link", { name: "Overview" }).getAttribute("aria-label")).toBe(
      "Overview",
    );
    expect(adminNav.getByRole("link", { name: "Users" }).getAttribute("aria-label")).toBe("Users");
    expect(adminNav.getByRole("link", { name: "Payments" }).getAttribute("aria-label")).toBe(
      "Payments",
    );
    expect(adminNav.getByRole("link", { name: "Extraction jobs" }).getAttribute("aria-label")).toBe(
      "Extraction jobs",
    );
    expect(adminNav.getByRole("link", { name: "Templates" }).getAttribute("aria-label")).toBe(
      "Templates",
    );
    expect(screen.getByRole("link", { name: "Back to workspace" }).getAttribute("aria-label")).toBe(
      "Back to workspace",
    );
  });
});
