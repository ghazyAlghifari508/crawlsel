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
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import type { DeleteRequest } from "~/features/scrape/types/history";
import { AppRecent } from "./app-recent";
import { AppSidebar, resolveActiveNav, resolveDetailId } from "./app-sidebar";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const item: ScrapeHistoryItem = {
  id: "s-1",
  sourceUrl: "https://example.com/docs",
  domain: "example.com",
  title: "Example site",
  mode: "html",
  status: "completed",
  createdAt: "2026-12-21T14:05:00.000Z",
};

function renderRecent(onDelete: (request: DeleteRequest) => void) {
  const onNavigate = vi.fn();
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const scrapeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape",
    component: () => (
      <AppRecent items={[item]} hidden={false} onNavigate={onNavigate} onDelete={onDelete} />
    ),
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/$id",
    component: () => <div>Detail route</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([scrapeRoute, detailRoute]),
    history: createMemoryHistory({ initialEntries: ["/scrape"] }),
  });
  render(<RouterProvider router={router} />);
  return { router, onNavigate };
}

describe("resolveDetailId", () => {
  it("extracts the open detail id and ignores history and non-scrape routes", () => {
    expect(resolveDetailId("/scrape/abc-123")).toBe("abc-123");
    expect(resolveDetailId("/scrape/abc-123/")).toBe("abc-123");
    expect(resolveDetailId("/scrape/abc%20def")).toBe("abc def");
    expect(resolveDetailId("/scrape/%E0%A4%A")).toBe("%E0%A4%A");
    expect(resolveDetailId("/scrape/history")).toBeNull();
    expect(resolveDetailId("/scrape/history/extra")).toBeNull();
    expect(resolveDetailId("/scrape")).toBeNull();
    expect(resolveDetailId("/scrape/")).toBeNull();
    expect(resolveDetailId("/account")).toBeNull();
  });
});

describe("resolveActiveNav", () => {
  it("lights the row of the destination the workspace is showing", () => {
    expect(resolveActiveNav("/scrape")).toBe("extract");
    expect(resolveActiveNav("/scrape/history")).toBe("history");
    expect(resolveActiveNav("/inspiration")).toBe("inspiration");
    // The protected template detail renders inside the workspace shell.
    expect(resolveActiveNav("/templates")).toBe("templates");
    expect(resolveActiveNav("/templates/paper-lantern")).toBe("templates");
    expect(resolveActiveNav("/account")).toBeUndefined();
  });
});

function renderAppSidebar({
  defaultCollapsed = false,
  storageKey = "test-app-sidebar",
  recent = [item],
}: {
  defaultCollapsed?: boolean;
  storageKey?: string;
  recent?: ScrapeHistoryItem[];
} = {}) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routes = [
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/scrape",
      component: () => (
        <SidebarProvider
          storageKey={storageKey}
          defaultCollapsed={defaultCollapsed}
          mobileBelow={768}
        >
          <AppSidebar
            session={{ id: "u1", email: "owner@example.test" }}
            billing={null}
            recent={recent}
            onNavigate={() => undefined}
            onNewExtraction={() => undefined}
            onSignOut={async () => ({ ok: true })}
          />
        </SidebarProvider>
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/scrape/history",
      component: () => <div>History route</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/scrape/$id",
      component: () => <div>Detail route</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/inspiration",
      component: () => <div>Inspiration route</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/templates",
      component: () => <div>Templates route</div>,
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ["/scrape"] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("AppSidebar geometry, navigation, and collapse state", () => {
  it("uses 248px expanded width and keeps every destination in the main nav", async () => {
    renderAppSidebar();

    const aside = await screen.findByLabelText(copy.shell.sidebarLabel);
    expect(aside.style.width).toBe("248px");
    expect(aside.hasAttribute("data-rail")).toBe(false);
    expect(screen.getByRole("button", { name: copy.shell.newExtraction })).toBeDefined();

    const nav = within(screen.getByRole("navigation", { name: copy.shell.navigationLabel }));
    expect(nav.getByRole("link", { name: copy.shell.extract }).getAttribute("href")).toBe(
      "/scrape",
    );
    expect(nav.getByRole("link", { name: copy.navigation.history }).getAttribute("href")).toBe(
      "/scrape/history",
    );
    expect(nav.getByRole("link", { name: copy.navigation.inspiration }).getAttribute("href")).toBe(
      "/inspiration",
    );
    // Both public catalogs are ordinary router links, not new tabs.
    expect(nav.getByRole("link", { name: copy.navigation.templates }).getAttribute("href")).toBe(
      "/templates",
    );
    expect(
      nav.getByRole("link", { name: copy.navigation.templates }).getAttribute("target"),
    ).toBeNull();
    expect(screen.getByText(copy.shell.recent)).toBeDefined();
  });

  it("uses 64px collapsed rail with accessible link labels and hides recent items", async () => {
    renderAppSidebar({ defaultCollapsed: true });

    const aside = await screen.findByLabelText(copy.shell.sidebarLabel);
    expect(aside.style.width).toBe("64px");
    expect(aside.hasAttribute("data-rail")).toBe(true);
    expect(
      screen.getByRole("button", { name: copy.shell.newExtraction }).getAttribute("aria-label"),
    ).toBe(copy.shell.newExtraction);

    const nav = within(screen.getByRole("navigation", { name: copy.shell.navigationLabel }));
    expect(nav.getByRole("link", { name: copy.shell.extract }).getAttribute("aria-label")).toBe(
      copy.shell.extract,
    );
    expect(
      nav.getByRole("link", { name: copy.navigation.history }).getAttribute("aria-label"),
    ).toBe(copy.navigation.history);
    expect(
      nav.getByRole("link", { name: copy.navigation.inspiration }).getAttribute("aria-label"),
    ).toBe(copy.navigation.inspiration);
    expect(
      nav.getByRole("link", { name: copy.navigation.templates }).getAttribute("aria-label"),
    ).toBe(copy.navigation.templates);
    expect(screen.queryByText(copy.shell.recent)).toBeNull();
    expect(
      screen.getByRole("button", {
        name: `${copy.navigation.accountMenuLabel}: owner@example.test`,
      }),
    ).toBeDefined();
  });

  it("toggles collapse state with Ctrl+B and persists preference", async () => {
    renderAppSidebar({ storageKey: "persist-test-sidebar" });

    const aside = await screen.findByLabelText(copy.shell.sidebarLabel);
    expect(aside.style.width).toBe("248px");

    fireEvent.keyDown(document, { key: "b", ctrlKey: true });
    await waitFor(() => {
      expect(aside.style.width).toBe("64px");
    });
    expect(window.localStorage.getItem("persist-test-sidebar:collapsed")).toBe("true");
  });
});

describe("AppRecent", () => {
  it("requests single deletion without navigating away from the current route", async () => {
    const onDelete = vi.fn();
    const { router, onNavigate } = renderRecent(onDelete);

    const trash = await screen.findByRole("button", {
      name: `${copy.history.deleteOne} Example site`,
    });
    fireEvent.click(trash);

    expect(onDelete).toHaveBeenCalledWith({
      kind: "single",
      id: "s-1",
      label: "Example site",
    });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/scrape");
  });

  it("keeps normal row navigation working", async () => {
    const onDelete = vi.fn();
    const { router, onNavigate } = renderRecent(onDelete);

    const row = await screen.findByRole("link", { name: /Example site/ });
    fireEvent.click(row);

    await waitFor(() => expect(router.state.location.pathname).toBe("/scrape/s-1"));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("renders nothing when hidden in the collapsed rail", () => {
    render(<AppRecent items={[item]} hidden={true} onNavigate={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(copy.shell.recent)).toBeNull();
  });
});
