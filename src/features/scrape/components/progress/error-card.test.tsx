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
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { ErrorCard } from "./error-card";

afterEach(cleanup);

function detail(metadata: ScrapeDetail["metadata"], mode: ScrapeMode = "html"): ScrapeDetail {
  return {
    id: "scrape-1",
    sourceUrl: "https://example.com/gallery",
    domain: "example.com",
    title: "Example",
    mode,
    status: "failed",
    metadata: { mode, stage: "failed", ...metadata },
    createdAt: "2026-12-28T00:00:00.000Z",
    updatedAt: "2026-12-28T00:00:05.000Z",
    artifacts: [],
    images: [],
    pages: [],
    crawlScope: null,
    document: null,
  };
}

function renderCard(ui: React.ReactNode) {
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
  const router = createRouter({
    routeTree: rootRoute.addChildren([scrapeRoute, detailRoute]),
    history: createMemoryHistory({ initialEntries: ["/scrape/scrape-1"] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("ErrorCard", () => {
  it("keeps the error code and failed stage visible and retries from the same job", async () => {
    const onRetry = vi.fn();
    const { container } = renderCard(
      <ErrorCard
        detail={detail({ errorDetail: "CAPTURE_FAILED", failedAtStage: "extracting" })}
        now={Date.now()}
        retrying={false}
        onRetry={onRetry}
      />,
    );

    expect((await screen.findByRole("heading", { level: 2 })).textContent).toBe(
      "The page could not be captured",
    );
    expect(container.textContent).toContain(copy.detail.errorCode);
    expect(container.textContent).toContain("CAPTURE_FAILED");
    expect(container.textContent).toContain(copy.detail.failedAt);
    expect(container.textContent).toContain(copy.progress.stages.extractingHtml);
    expect(container.querySelector("details")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.detail.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(
      screen
        .getByRole("link", { name: new RegExp(copy.detail.openWorkspace) })
        .getAttribute("href"),
    ).toContain("mode=html");
  });

  it("offers only the workspace action when the failure cannot be retried", async () => {
    renderCard(
      <ErrorCard
        detail={detail({ errorDetail: "WEBSITE_ACCESS_DENIED" })}
        now={Date.now()}
        retrying={false}
        onRetry={vi.fn()}
      />,
    );

    await screen.findByRole("link", { name: new RegExp(copy.detail.openWorkspace) });
    expect(screen.queryByRole("button", { name: copy.detail.retry })).toBeNull();
  });

  it("shows the server cooldown alongside the retry policy hint", async () => {
    const now = Date.parse("2026-12-28T00:00:00.000Z");
    const { container } = renderCard(
      <ErrorCard
        detail={detail({
          errorDetail: "WEBSITE_RATE_LIMITED",
          retryAfterExpiresAt: "2026-12-28T00:00:30.000Z",
        })}
        now={now}
        retrying={false}
        onRetry={vi.fn()}
      />,
    );

    await screen.findByRole("heading", { level: 2 });
    expect(container.textContent).toContain(copy.detail.retryAvailableIn(30));
    expect(container.textContent).toContain(
      "The website is still limiting automated requests. Wait until the cooldown ends.",
    );
    expect(screen.getByRole("button", { name: copy.detail.retry })).toBeDefined();
  });

  it("reports an unclassified failure honestly and never renders a raw exception", async () => {
    const { container } = renderCard(
      <ErrorCard
        detail={detail({
          errorDetail: "SOMETHING_NEW",
          errorMessage:
            "TypeError: Cannot read properties of undefined\n    at handler (/srv/app.ts:1:2)",
        })}
        now={Date.now()}
        retrying={false}
        onRetry={vi.fn()}
      />,
    );

    await screen.findByRole("heading", { level: 2 });
    expect(container.textContent).toContain("UNEXPECTED_ERROR");
    expect(container.textContent).toContain("Processing stopped unexpectedly");
    expect(container.textContent).not.toContain("TypeError");
    expect(container.textContent).not.toContain("/srv/app.ts");
  });
});
