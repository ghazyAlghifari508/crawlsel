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
import { copy } from "~/config/copy";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import type { DeleteRequest } from "~/features/scrape/types/history";
import { AppRecent } from "./app-recent";
import { resolveDetailId } from "./app-sidebar";

afterEach(cleanup);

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
