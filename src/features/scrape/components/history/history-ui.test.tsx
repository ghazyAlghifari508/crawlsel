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
import { copy } from "~/config/copy";
import type { HistorySelectionController } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { HistoryError } from "./history-error";
import { HistoryList, type HistoryListProps } from "./history-list";
import { HistoryPending } from "./history-pending";

afterEach(cleanup);

function renderHistory(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const scrapeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape",
    component: () => null,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/$id",
    component: () => null,
  });
  const historyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/history",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([scrapeRoute, detailRoute, historyRoute]),
    history: createMemoryHistory({ initialEntries: ["/scrape/history"] }),
  });
  return render(<RouterProvider router={router} />);
}

function selection(): HistorySelectionController {
  return {
    scope: "none",
    ids: new Set(),
    count: 0,
    filteredTotal: 0,
    truncated: false,
    notice: null,
    clear: () => undefined,
    toggle: () => undefined,
    replace: () => undefined,
    setPageSelection: () => undefined,
    applyFiltered: () => undefined,
  };
}

function historyItem(overrides: Partial<ScrapeHistoryItem> = {}): ScrapeHistoryItem {
  return {
    id: "s-1",
    sourceUrl: "https://example.com/docs",
    domain: "example.com",
    title: "Example site",
    mode: "html",
    status: "completed",
    createdAt: "2026-12-21T14:05:00.000Z",
    ...overrides,
  };
}

function listProps(overrides: Partial<HistoryListProps> = {}): HistoryListProps {
  return {
    search: parseScrapeHistorySearch({}),
    items: [],
    total: 0,
    hasHistory: false,
    selection: selection(),
    onSearchChange: vi.fn(),
    onSelectFiltered: vi.fn(),
    onDelete: vi.fn(),
    deleteRequest: null,
    deleting: false,
    onCancelDelete: vi.fn(),
    onConfirmDelete: vi.fn(),
    message: null,
    preparing: false,
    ...overrides,
  };
}

describe("History page states", () => {
  it("shows the first-time empty state inside the table with a working extract action", async () => {
    renderHistory(<HistoryList {...listProps()} />);

    expect(await screen.findByText(copy.history.empty)).toBeDefined();
    expect(screen.getByText(copy.history.emptyBody)).toBeDefined();
    expect(screen.getByRole("link", { name: copy.history.start }).getAttribute("href")).toBe(
      "/scrape",
    );
    expect(screen.queryByText(copy.history.filteredEmpty)).toBeNull();
    expect(screen.getByLabelText(copy.history.searchLabel).hasAttribute("disabled")).toBe(true);
    expect(screen.getByLabelText(copy.history.modeFilter).hasAttribute("disabled")).toBe(true);
    expect(screen.getByLabelText(copy.history.statusFilter).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("columnheader", { name: copy.history.columnWebsite })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: copy.history.columnMode })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: copy.history.columnStatus })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: copy.history.columnDate })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: copy.history.columnActions })).toBeDefined();
  });

  it("distinguishes filtered-empty history and resets only the search and filters", async () => {
    const onSearchChange = vi.fn();
    const search = parseScrapeHistorySearch({
      q: "missing",
      mode: "crawl",
      status: "failed",
      sort: "oldest",
      pageSize: 20,
    });
    const { container } = renderHistory(
      <HistoryList
        {...listProps({
          search,
          hasHistory: true,
          onSearchChange,
        })}
      />,
    );

    expect(await screen.findByText(copy.history.filteredEmpty)).toBeDefined();
    expect(screen.getByText(copy.history.filteredEmptyBody)).toBeDefined();
    expect(screen.queryByRole("link", { name: copy.history.start })).toBeNull();
    expect(container.querySelector(".history-empty-illustration")).toBeNull();
    expect(screen.getByLabelText(copy.history.searchLabel).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: copy.history.clearFilters }));
    expect(onSearchChange).toHaveBeenCalledWith(
      parseScrapeHistorySearch({ sort: "oldest", pageSize: 20 }),
    );
  });

  it("renders the populated table with concise labels, actual statuses and working links", async () => {
    const longTitle = "A captured page title that is intentionally long enough to need truncation";
    const items = [
      historyItem({ id: "s-1", title: longTitle, mode: "html", status: "completed" }),
      historyItem({
        id: "s-2",
        sourceUrl: "https://design.example/",
        domain: "design.example",
        title: null,
        mode: "design",
        status: "failed",
      }),
      historyItem({
        id: "s-3",
        sourceUrl: "https://images.example/",
        domain: "images.example",
        title: "Gallery",
        mode: "images",
        status: "queued",
      }),
      historyItem({
        id: "s-4",
        sourceUrl: "https://crawl.example/",
        domain: "crawl.example",
        title: "Site map",
        mode: "crawl",
        status: "capturing",
      }),
    ];
    renderHistory(
      <HistoryList
        {...listProps({
          items,
          total: items.length,
          hasHistory: true,
        })}
      />,
    );

    expect(await screen.findByText(copy.history.columnWebsite)).toBeDefined();
    const table = screen.getByRole("table");
    expect(within(table).getByText("HTML")).toBeDefined();
    expect(within(table).getByText("DESIGN.md")).toBeDefined();
    expect(within(table).getByText("Images")).toBeDefined();
    expect(within(table).getByText("Crawl")).toBeDefined();
    expect(within(table).getByText("Completed")).toBeDefined();
    expect(within(table).getByText("Failed")).toBeDefined();
    expect(within(table).getByText("Queued")).toBeDefined();
    expect(within(table).getByText("Capturing")).toBeDefined();
    expect(within(table).getByText(longTitle).getAttribute("title")).toBe(longTitle);
    expect(within(table).getAllByText("design.example")).toHaveLength(1);
    expect(
      within(table).getAllByRole("link", { name: copy.history.open })[0]?.getAttribute("href"),
    ).toBe("/scrape/s-1");
    expect(within(table).getAllByRole("button", { name: copy.history.deleteOne })).toHaveLength(4);
    expect(screen.getByText("1–4 of 4")).toBeDefined();
    const time = table.querySelector("time");
    expect(time?.getAttribute("datetime")).toBe("2026-12-21T14:05:00.000Z");
  });

  it("updates mode, status and sort query state while resetting pagination", async () => {
    const onSearchChange = vi.fn();
    const search = parseScrapeHistorySearch({ page: 2, sort: "oldest", pageSize: 20 });
    renderHistory(
      <HistoryList
        {...listProps({
          search,
          items: [historyItem()],
          total: 1,
          hasHistory: true,
          onSearchChange,
        })}
      />,
    );

    fireEvent.change(await screen.findByLabelText(copy.history.modeFilter), {
      target: { value: "design" },
    });
    expect(onSearchChange).toHaveBeenLastCalledWith(
      parseScrapeHistorySearch({ mode: "design", sort: "oldest", pageSize: 20 }),
    );
    fireEvent.change(screen.getByLabelText(copy.history.statusFilter), {
      target: { value: "failed" },
    });
    expect(onSearchChange).toHaveBeenLastCalledWith(
      parseScrapeHistorySearch({ status: "failed", sort: "oldest", pageSize: 20 }),
    );
    fireEvent.change(screen.getByLabelText(copy.history.sortFilter), {
      target: { value: "newest" },
    });
    expect(onSearchChange).toHaveBeenLastCalledWith(
      parseScrapeHistorySearch({ sort: "newest", pageSize: 20 }),
    );
  });

  it("navigates pages and changes the page size through real query state", async () => {
    const onSearchChange = vi.fn();
    const search = parseScrapeHistorySearch({ page: 2, pageSize: 10 });
    const items = Array.from({ length: 10 }, (_, index) =>
      historyItem({ id: `s-${index + 1}`, sourceUrl: `https://example.com/${index + 1}` }),
    );
    renderHistory(
      <HistoryList
        {...listProps({
          search,
          items,
          total: 25,
          hasHistory: true,
          onSearchChange,
        })}
      />,
    );

    expect(await screen.findByText("11–20 of 25")).toBeDefined();
    expect(screen.getByText("Page 2 of 3")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: copy.history.previous }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ ...search, page: 1 });
    fireEvent.click(screen.getByRole("button", { name: copy.history.next }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ ...search, page: 3 });
    fireEvent.change(screen.getByLabelText(copy.history.pageSize), {
      target: { value: "20" },
    });
    expect(onSearchChange).toHaveBeenLastCalledWith(parseScrapeHistorySearch({ pageSize: 20 }));
  });

  it("uses semantic destructive button styling for bulk delete actions", async () => {
    const selected = new Set(["s-1", "s-2"]);
    renderHistory(
      <HistoryList
        {...listProps({
          items: [historyItem({ id: "s-1" }), historyItem({ id: "s-2" })],
          total: 2,
          hasHistory: true,
          selection: {
            ...selection(),
            scope: "none",
            ids: selected,
            count: 2,
          },
        })}
      />,
    );

    const bulkDelete = await screen.findByRole("button", { name: copy.history.deleteSelected });
    expect(bulkDelete.className).toContain("button-destructive");
    expect(bulkDelete.className).not.toContain("button-primary");
  });
});

describe("History loading and failure states", () => {
  it("renders the branded loading state without treating loading as empty history", () => {
    render(<HistoryPending />);
    expect(screen.getByRole("status").textContent).toContain(copy.history.loading);
    expect(document.querySelector(".workspace-loading__logo")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: copy.history.heading })).toBeNull();
    expect(screen.queryByText(copy.history.empty)).toBeNull();
  });

  it("renders a retryable history load failure instead of an empty state", async () => {
    const onRetry = vi.fn();
    renderHistory(<HistoryError onRetry={onRetry} />);
    expect(await screen.findByText(copy.history.loadErrorTitle)).toBeDefined();
    expect(screen.getByText(copy.history.loadErrorBody)).toBeDefined();
    expect(screen.queryByText(copy.history.empty)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: copy.history.retry }));
    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
  });
});
