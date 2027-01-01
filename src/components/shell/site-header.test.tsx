// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import type { SessionIdentity } from "~/features/auth/types";
import { SiteHeader } from "./site-header";

afterEach(() => {
  cleanup();
});

const session: SessionIdentity = { id: "u1", email: "owner@example.test" };

function renderHeader(
  { signedIn = false, path = "/" }: { signedIn?: boolean; path?: string } = {},
  initialEntry?: string,
) {
  const rootRoute = createRootRoute({
    component: () => <SiteHeader session={signedIn ? session : null} />,
  });
  for (const routePath of ["/inspiration", "/templates", "/pricing"]) {
    createRoute({ getParentRoute: () => rootRoute, path: routePath, component: () => null });
  }
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: () => null });
  createRoute({ getParentRoute: () => rootRoute, path: "/scrape", component: () => null });
  return render(
    <RouterProvider
      router={createRouter({
        routeTree: rootRoute,
        history: createMemoryHistory({ initialEntries: [initialEntry ?? path] }),
      })}
    />,
  );
}

describe("public site header", () => {
  it("lists every public destination for a guest and offers sign in", async () => {
    renderHeader({ path: "/inspiration" }, "/inspiration");

    const nav = within(await screen.findByRole("navigation", { name: copy.navigation.label }));
    expect(nav.getByRole("link", { name: copy.navigation.inspiration }).getAttribute("href")).toBe(
      "/inspiration",
    );
    expect(nav.getByRole("link", { name: copy.navigation.templates }).getAttribute("href")).toBe(
      "/templates",
    );
    expect(nav.getByRole("link", { name: copy.navigation.pricing }).getAttribute("href")).toBe(
      "/pricing",
    );

    // Sign in keeps the current destination so the visitor returns here.
    const signIn = screen.getByRole("link", { name: copy.navigation.signIn });
    expect(signIn.getAttribute("href")).toBe(`/sign-in?next=${encodeURIComponent("/inspiration")}`);
    expect(screen.queryByRole("link", { name: copy.navigation.workspace })).toBeNull();
  });

  it("replaces sign in with the workspace action once a session exists", async () => {
    renderHeader({ signedIn: true, path: "/pricing" }, "/pricing");

    const workspace = await screen.findByRole("link", { name: copy.navigation.workspace });
    expect(workspace.getAttribute("href")).toBe("/scrape");
    expect(screen.queryByRole("link", { name: copy.navigation.signIn })).toBeNull();
    // Workspace is an action on the right, never a fourth center link.
    const nav = within(screen.getByRole("navigation", { name: copy.navigation.label }));
    expect(nav.queryByRole("link", { name: copy.navigation.workspace })).toBeNull();
  });

  it("marks only the current destination as the active page", async () => {
    renderHeader({}, "/templates?type=html");

    const nav = within(await screen.findByRole("navigation", { name: copy.navigation.label }));
    const templates = nav.getByRole("link", { name: copy.navigation.templates });
    expect(templates.getAttribute("aria-current")).toBe("page");
    expect(templates.getAttribute("data-status")).toBe("active");

    for (const name of [copy.navigation.inspiration, copy.navigation.pricing]) {
      const link = nav.getByRole("link", { name });
      expect(link.getAttribute("aria-current")).toBeNull();
      expect(link.getAttribute("data-status")).toBeNull();
    }
  });
});
