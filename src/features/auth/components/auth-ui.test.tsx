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
import { AccountMenu } from "~/components/shell/account-menu";
import { AppSidebar } from "~/components/shell/app-sidebar";
import { SiteHeader } from "~/components/shell/site-header";
import { SidebarProvider } from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { copy } from "~/config/copy";
import { AccountView } from "~/features/auth/components/account-view";
import { SignInView } from "~/features/auth/components/sign-in-view";
import { useSignOutAction } from "~/features/auth/hooks/use-sign-out-action";

let signOutTriggerMock = vi.fn(async () => ({ ok: true }));

function SignOutTrigger() {
  const signOut = useSignOutAction(signOutTriggerMock);
  return (
    <button type="button" onClick={() => void signOut()}>
      Trigger sign out
    </button>
  );
}

afterEach(cleanup);

function renderWithRouter(ui: ReactNode, initialEntry = "/scrape?mode=html") {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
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
  const accountRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <>{ui}</>,
  });
  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <>{ui}</>,
  });
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: () => <>{ui}</>,
  });
  const signInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/sign-in",
    component: () => <>{ui}</>,
  });
  const inspirationRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inspiration",
    component: () => <>{ui}</>,
  });
  const pricingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/pricing",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      scrapeRoute,
      historyRoute,
      accountRoute,
      billingRoute,
      adminRoute,
      signInRoute,
      inspirationRoute,
      pricingRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("Authentication UI components", () => {
  it("renders unavailable state honestly when Google OAuth is disabled", async () => {
    renderWithRouter(
      <SignInView googleEnabled={false} destination="/scrape" errorCallbackURL="/sign-in" />,
      "/sign-in",
    );

    expect(await screen.findByText(copy.auth.signIn.providerUnavailableTitle)).toBeDefined();
    expect(screen.queryByRole("button", { name: copy.auth.signIn.continueWithGoogle })).toBeNull();
    expect(
      screen.getByRole("link", { name: copy.auth.signIn.returnHome }).getAttribute("href"),
    ).toBe("/");
    expect(screen.queryByText(copy.auth.signIn.backToWorkspace)).toBeNull();
    expect(screen.getByRole("heading", { name: copy.auth.signIn.heading })).toBeDefined();
  });

  it("prevents duplicate Google sign-in submissions and displays sanitized errors", async () => {
    let resolveAuth: ((value: { ok: boolean; error?: string }) => void) | undefined;
    const onSignIn = vi.fn(
      () =>
        new Promise<{ ok: boolean; error?: string }>((resolve) => {
          resolveAuth = resolve;
        }),
    );

    renderWithRouter(
      <SignInView
        googleEnabled={true}
        destination="/scrape?mode=html"
        errorCallbackURL="/sign-in?next=%2Fscrape%3Fmode%3Dhtml"
        initialError={copy.auth.errors.accessDenied}
        onSignIn={onSignIn}
      />,
      "/sign-in",
    );

    expect(await screen.findByText(copy.auth.errors.accessDenied)).toBeDefined();
    const button = screen.getByRole("button", { name: copy.auth.signIn.continueWithGoogle });
    expect(button.querySelector('img[src="/google-g-logo.png"]')).not.toBeNull();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.querySelector('img[src="/google-g-logo.png"]')).toBeNull();
    expect(button.querySelector(".spin")).not.toBeNull();

    resolveAuth?.({ ok: false, error: copy.auth.errors.genericSignIn });
    await waitFor(() => {
      expect(screen.getByText(copy.auth.errors.genericSignIn)).toBeDefined();
    });
    expect(button.hasAttribute("disabled")).toBe(false);
  });

  it("renders signed-out public navigation with a next-preserving sign-in link", async () => {
    const signedOut = renderWithRouter(<SiteHeader session={null} />, "/scrape?mode=html");
    const signInLink = await screen.findByRole("link", { name: copy.navigation.signIn });
    expect(signInLink.getAttribute("href")).toContain("/sign-in");
    expect(signInLink.getAttribute("href")).toContain(encodeURIComponent("/scrape?mode=html"));
    expect(screen.getByRole("link", { name: copy.navigation.inspiration })).toBeDefined();
    expect(screen.getByRole("link", { name: copy.navigation.pricing })).toBeDefined();
    expect(screen.queryByRole("link", { name: copy.navigation.history })).toBeNull();
    expect(screen.queryByRole("link", { name: copy.navigation.workspace })).toBeNull();
    signedOut.unmount();
  });

  it("replaces the signed-in public account dropdown with a Workspace action only", async () => {
    renderWithRouter(
      <SiteHeader session={{ id: "u1", email: "designer@example.test" }} />,
      "/pricing",
    );

    const workspace = await screen.findByRole("link", { name: copy.navigation.workspace });
    expect(workspace.getAttribute("href")).toBe("/scrape");
    expect(workspace.className).toContain("button-primary");
    expect(screen.getByRole("link", { name: copy.navigation.inspiration })).toBeDefined();
    expect(screen.getByRole("link", { name: copy.navigation.pricing })).toBeDefined();
    expect(screen.queryByRole("link", { name: copy.navigation.signIn })).toBeNull();
    expect(screen.queryByRole("link", { name: copy.navigation.history })).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: `${copy.navigation.accountMenuLabel}: designer@example.test`,
      }),
    ).toBeNull();
  });

  it("renders the sidebar account menu with identity, links, sign-out failure handling and Escape focus restore", async () => {
    const onSignOut = vi.fn(async () => ({ ok: false, error: copy.auth.errors.signOutFailed }));
    const onNavigate = vi.fn();
    renderWithRouter(
      <AccountMenu
        session={{ id: "u1", email: "jane.doe@example.test" }}
        rail={false}
        onSignOut={onSignOut}
        onNavigate={onNavigate}
      />,
      "/scrape",
    );

    const trigger = await screen.findByRole("button", {
      name: `${copy.navigation.accountMenuLabel}: jane.doe@example.test`,
    });
    expect(trigger.textContent).toContain("JD");
    fireEvent.click(trigger);

    const menu = await screen.findByRole("menu", { name: copy.navigation.accountMenuLabel });
    expect(menu).toBeDefined();
    expect(screen.getAllByText("jane.doe@example.test").length).toBeGreaterThan(1);
    expect(
      screen.getByRole("menuitem", { name: copy.navigation.account }).getAttribute("href"),
    ).toBe("/settings");

    expect(
      screen.getByRole("menuitem", { name: copy.navigation.billing }).getAttribute("href"),
    ).toBe("/billing");
    expect(screen.queryByRole("menuitem", { name: copy.navigation.history })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Admin console" })).toBeNull();
    expect(menu.querySelectorAll('[role="group"]')).toHaveLength(2);
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(1);

    const signOutItem = screen.getByRole("menuitem", { name: copy.navigation.signOut });
    expect(signOutItem.className).not.toContain("text-red-600");
    expect(signOutItem.className).not.toContain("dark:text-red-400");

    // Pressing sign-out prevents failure silence and surfaces the error inside the open menu.
    fireEvent.click(signOutItem);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(copy.auth.errors.signOutFailed);
    });

    // Escape closes the menu and restores focus to the trigger button.
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it("exposes admin navigation only in the authorized account menu without History", async () => {
    renderWithRouter(
      <AccountMenu
        session={{ id: "admin", email: "admin@example.test" }}
        isAdmin
        rail={false}
        onSignOut={async () => ({ ok: true })}
      />,
      "/scrape",
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: `${copy.navigation.accountMenuLabel}: admin@example.test`,
      }),
    );
    const menu = await screen.findByRole("menu", { name: copy.navigation.accountMenuLabel });
    expect(screen.queryByRole("menuitem", { name: copy.navigation.history })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Admin console" }).getAttribute("href")).toBe(
      "/admin",
    );
    expect(menu.querySelectorAll('[role="group"]')).toHaveLength(3);
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(2);
    expect(screen.getByRole("menuitem", { name: copy.navigation.signOut }).className).not.toContain(
      "text-red-600",
    );
  });

  it("renders minimal account details and prevents duplicate sign-out clicks", async () => {
    let resolveSignOut: ((value: { ok: boolean }) => void) | undefined;
    const onSignOut = vi.fn(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveSignOut = resolve;
        }),
    );

    renderWithRouter(
      <AccountView
        account={{
          name: "Dev",
          image: null,
          email: "dev@example.test",
          emailVerified: true,
          provider: "google",
          createdAt: "2026-12-01T00:00:00.000Z",
        }}
        onSignOut={onSignOut}
      />,
      "/settings",
    );

    expect(await screen.findByText("dev@example.test")).toBeDefined();
    expect(screen.getByText(copy.auth.account.providerGoogleVerified)).toBeDefined();
    expect(screen.queryByRole("link", { name: "Admin console" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Credit activity" })).toBeNull();
    expect(
      screen.getByRole("link", { name: copy.auth.account.historyLink }).getAttribute("href"),
    ).toBe("/scrape/history");

    const signOutBtn = screen.getByRole("button", { name: copy.navigation.signOut });
    fireEvent.click(signOutBtn);
    fireEvent.click(signOutBtn);
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(signOutBtn.hasAttribute("disabled")).toBe(true);

    resolveSignOut?.({ ok: true });
    await waitFor(() => {
      expect(signOutBtn.hasAttribute("disabled")).toBe(false);
    });
  });

  it("renders authenticated workspace sidebar without any guest Sign in action", async () => {
    renderWithRouter(
      <SidebarProvider storageKey="test-sidebar" mobileBelow={768}>
        <AppSidebar
          session={{ id: "u1", email: "owner@example.test" }}
          billing={null}
          recent={[]}
          onNavigate={() => undefined}
          onNewExtraction={() => undefined}
          onSignOut={async () => ({ ok: true })}
        />
      </SidebarProvider>,
      "/scrape",
    );

    expect(
      await screen.findByRole("button", {
        name: `${copy.navigation.accountMenuLabel}: owner@example.test`,
      }),
    ).toBeDefined();
    expect(screen.queryByRole("link", { name: copy.navigation.signIn })).toBeNull();
    expect(screen.getByText(copy.shell.creditsUnavailable)).toBeDefined();
  });

  it("redirects from /scrape to / on sign-out instead of lingering inside the workspace", async () => {
    signOutTriggerMock = vi.fn(async () => ({ ok: true }));

    const rootRoute = createRootRoute({ component: () => <Outlet /> });
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: () => <div>Public home</div>,
    });
    const scrapeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/scrape",
      component: SignOutTrigger,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, scrapeRoute]),
      history: createMemoryHistory({ initialEntries: ["/scrape"] }),
    });

    render(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole("button", { name: "Trigger sign out" }));

    expect(await screen.findByText("Public home")).toBeDefined();
    expect(signOutTriggerMock).toHaveBeenCalledTimes(1);
    expect(router.state.location.pathname).toBe("/");
  });
});
