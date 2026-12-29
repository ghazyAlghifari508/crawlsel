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
import { copy } from "~/config/copy";
import { COMPOSER_ACTION_LABELS } from "~/features/scrape/components/composer/composer-config";
import { DetailView } from "~/features/scrape/components/detail/detail-view";
import { DeleteDialog } from "~/features/scrape/components/history/delete-dialog";
import { HistoryList } from "~/features/scrape/components/history/history-list";
import { HistoryRow } from "~/features/scrape/components/history/history-row";
import { WorkspaceForm } from "~/features/scrape/components/workspace/workspace-form";
import type { HistorySelectionController } from "~/features/scrape/hooks/use-history-selection";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";

afterEach(cleanup);

function renderWithRouter(ui: ReactNode, initialEntry = "/scrape") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const scrapeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape",
    component: () => <>{ui}</>,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/$id",
    component: () => <>{ui}</>,
  });
  const historyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/scrape/history",
    component: () => <>{ui}</>,
  });
  const signInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/sign-in",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([scrapeRoute, detailRoute, historyRoute, signInRoute]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("Workspace, detail, and history authentication integration", () => {
  it("does not render a guest sign-in gate inside the authenticated workspace form", async () => {
    renderWithRouter(
      <WorkspaceForm
        mode="html"
        groups={ADVANCED_PARAMETER_GROUPS.html}
        available={true}
        maxDesignViews={4}
      />,
    );

    const input = await screen.findByLabelText(copy.workspace.form.urlLabel);
    expect(screen.queryByRole("link", { name: copy.navigation.signIn })).toBeNull();
    fireEvent.change(input, { target: { value: "example.com" } });
    const submitBtn = screen.getByRole("button", { name: COMPOSER_ACTION_LABELS.html });
    expect(submitBtn.hasAttribute("disabled")).toBe(false);

    const advancedBtn = screen.getByRole("button", { name: copy.workspace.form.advanced });
    fireEvent.click(advancedBtn);
    expect(advancedBtn.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps mode-specific labels, credit estimates, and option values across all four modes", async () => {
    const modes = ["html", "design", "images", "crawl"] as const;
    const creditLabels = {
      html: "2 credits",
      design: "5 credits",
      images: "3 credits",
      crawl: "Up to 10 credits",
    } as const;

    for (const mode of modes) {
      renderWithRouter(
        <WorkspaceForm
          mode={mode}
          groups={ADVANCED_PARAMETER_GROUPS[mode]}
          available={true}
          maxDesignViews={4}
        />,
      );

      await screen.findByLabelText(copy.workspace.form.urlLabel);
      expect(screen.getByRole("button", { name: COMPOSER_ACTION_LABELS[mode] })).toBeDefined();
      expect(screen.getByText(creditLabels[mode], { exact: false })).toBeDefined();

      const advancedBtn = screen.getByRole("button", { name: copy.workspace.form.advanced });
      fireEvent.click(advancedBtn);
      expect(advancedBtn.getAttribute("aria-expanded")).toBe("true");
      fireEvent.click(advancedBtn);
      expect(advancedBtn.getAttribute("aria-expanded")).toBe("false");
      cleanup();
    }

    renderWithRouter(
      <WorkspaceForm
        mode="design"
        groups={ADVANCED_PARAMETER_GROUPS.design}
        available={true}
        maxDesignViews={4}
      />,
    );

    const advancedBtn = await screen.findByRole("button", { name: copy.workspace.form.advanced });
    fireEvent.click(advancedBtn);
    const viewport = screen.getByRole("combobox", { name: /Viewports/ }) as HTMLSelectElement;
    fireEvent.change(viewport, { target: { value: "mobile" } });
    expect(viewport.value).toBe("mobile");
    fireEvent.click(advancedBtn);
    expect(screen.queryByRole("combobox", { name: /Viewports/ })).toBeNull();
    fireEvent.click(advancedBtn);
    expect((screen.getByRole("combobox", { name: /Viewports/ }) as HTMLSelectElement).value).toBe(
      "mobile",
    );
    cleanup();

    renderWithRouter(
      <WorkspaceForm
        mode="crawl"
        groups={ADVANCED_PARAMETER_GROUPS.crawl}
        available={true}
        maxDesignViews={4}
      />,
    );
    const crawlAdvancedBtn = await screen.findByRole("button", {
      name: copy.workspace.form.advanced,
    });
    fireEvent.click(crawlAdvancedBtn);
    const maxPagesInput = screen.getByRole("spinbutton", { name: /Maximum pages/i });
    fireEvent.change(maxPagesInput, { target: { value: "20" } });
    expect(screen.getByText("Up to 20 credits")).toBeDefined();
  });

  it("handles expired session cleanly during workspace submission", async () => {
    const originalFetch = globalThis.fetch;
    const onUnauthenticated = vi.fn();
    globalThis.fetch = vi.fn(async () =>
      Response.json({ error: "Sign in to continue.", code: "UNAUTHENTICATED" }, { status: 401 }),
    ) as typeof fetch;

    try {
      renderWithRouter(
        <WorkspaceForm
          mode="design"
          groups={ADVANCED_PARAMETER_GROUPS.design}
          available={true}
          maxDesignViews={4}
          onUnauthenticated={onUnauthenticated}
        />,
      );

      const input = await screen.findByLabelText(copy.workspace.form.urlLabel);
      fireEvent.change(input, { target: { value: "example.com" } });
      fireEvent.click(screen.getByRole("button", { name: COMPOSER_ACTION_LABELS.design }));

      await waitFor(() => {
        expect(onUnauthenticated).toHaveBeenCalledTimes(1);
      });
      expect(screen.getByText(copy.auth.notice.expiredTitle)).toBeDefined();
      expect(screen.getByRole("link", { name: copy.navigation.signIn }).getAttribute("href")).toBe(
        "/sign-in?next=%2Fscrape%3Fmode%3Ddesign",
      );
      expect(
        screen
          .getByRole("button", { name: COMPOSER_ACTION_LABELS.design })
          .hasAttribute("disabled"),
      ).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("stops status polling and surfaces expired session notice on 401 in DetailView", async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn(async () =>
      Response.json({ error: "Sign in to continue.", code: "UNAUTHENTICATED" }, { status: 401 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const initial: ScrapeDetail = {
      id: "scrape-expired-1",
      sourceUrl: "https://example.com/",
      domain: "example.com",
      title: "Example",
      mode: "html",
      status: "queued",
      metadata: { mode: "html", stage: "queued", progress: 15 },
      createdAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T00:00:00.000Z",
      artifacts: [],
      images: [],
      pages: [],
      crawlScope: null,
      document: null,
    };

    try {
      const onUnauthenticated = vi.fn();
      renderWithRouter(
        <DetailView initial={initial} onUnauthenticated={onUnauthenticated} />,
        "/scrape/scrape-expired-1",
      );

      await waitFor(() => {
        expect(screen.getByText(copy.auth.notice.expiredTitle)).toBeDefined();
      });
      expect(onUnauthenticated).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("link", { name: copy.navigation.signIn }).getAttribute("href")).toBe(
        "/sign-in?next=%2Fscrape%2Fscrape-expired-1",
      );
      expect(screen.queryByRole("link", { name: copy.auth.signIn.backToWorkspace })).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("identifies target scope and restores focus in DeleteDialog and renders mode labels in HistoryRow", async () => {
    const onCancel = vi.fn();
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <DeleteDialog
        request={{ kind: "single", id: "id-1", label: "docs.example.test" }}
        deleting={false}
        onCancel={onCancel}
        onConfirm={() => undefined}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Delete extraction for docs.example.test?");
    expect(document.activeElement?.textContent).toBe(copy.history.cancel);
    expect(screen.getByRole("button", { name: copy.history.cancel }).className).toContain(
      "button-secondary",
    );
    expect(screen.getByRole("button", { name: copy.history.confirmDelete }).className).toContain(
      "button-destructive",
    );
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <DeleteDialog
        request={null}
        deleting={false}
        onCancel={onCancel}
        onConfirm={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(trigger);
    trigger.remove();

    renderWithRouter(
      <table>
        <tbody>
          <HistoryRow
            item={{
              id: "s-1",
              sourceUrl: "https://example.com/",
              domain: "example.com",
              title: "Example site",
              mode: "design",
              status: "completed",
              createdAt: "2026-12-21T00:00:00.000Z",
            }}
            checked={false}
            onToggle={() => undefined}
            onDelete={() => undefined}
          />
        </tbody>
      </table>,
      "/scrape/history",
    );

    expect(await screen.findByText("DESIGN.md")).toBeDefined();
    expect(screen.getByText("Completed")).toBeDefined();
    expect(screen.getByRole("link", { name: copy.history.open }).getAttribute("href")).toBe(
      "/scrape/s-1",
    );
  });

  it("renders honest empty and filtered-empty history states with filter clearing", async () => {
    const emptySelection: HistorySelectionController = {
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
    const onSearchChange = vi.fn();

    renderWithRouter(
      <HistoryList
        search={parseScrapeHistorySearch({ q: "no-match", mode: "crawl" })}
        items={[]}
        total={0}
        hasHistory={true}
        selection={emptySelection}
        onSearchChange={onSearchChange}
        onSelectFiltered={() => undefined}
        onDelete={() => undefined}
        deleteRequest={null}
        deleting={false}
        onCancelDelete={() => undefined}
        onConfirmDelete={() => undefined}
        message={null}
        preparing={false}
      />,
      "/scrape/history",
    );

    expect(await screen.findByText(copy.history.filteredEmpty)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: copy.history.clearFilters }));
    expect(onSearchChange).toHaveBeenCalledWith(parseScrapeHistorySearch({}));
  });
});
