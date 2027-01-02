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
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActiveCreationsSection } from "~/features/templates/components/admin/active-creations-section";
import { TemplateCreationProgressView } from "~/features/templates/components/admin/template-creation-progress-view";
import { TemplateTypeDialog } from "~/features/templates/components/admin/template-type-dialog";
import type {
  TemplateCreationIntentDetail,
  TemplateCreationIntentSummary,
} from "~/features/templates/types/creation";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderWithRouter(ui: ReactNode, initialEntry = "/admin/templates") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routes = [
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/templates",
      component: () => (initialEntry === "/admin/templates" ? <>{ui}</> : <div>List</div>),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/templates/creating/$intentId",
      component: () =>
        initialEntry.startsWith("/admin/templates/creating/") ? <>{ui}</> : <div>Creating</div>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/templates/$templateId/edit",
      component: () => <div>Edit</div>,
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeIntent(
  overrides: Partial<TemplateCreationIntentDetail> = {},
): TemplateCreationIntentDetail {
  const now = "2027-01-02T05:00:00.000Z";
  return {
    id: "intent-1",
    source: "extract",
    templateType: "html",
    sourceUrl: "https://example.org",
    sourceHostname: "example.org",
    scrapeId: "scrape-1",
    templateId: null,
    status: "awaiting_extraction",
    scrapeStatus: "capturing",
    stageLabel: "Capturing page",
    failureCode: null,
    failureMessage: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    websiteName: "Example",
    screenshotUrl: null,
    templateName: null,
    templateSlug: null,
    scrapeMetadata: {},
    retryAllowed: false,
    retryHint: null,
    retryCreditCost: null,
    ...overrides,
  };
}

describe("TPL-07 admin creation UI", () => {
  it("shows only DESIGN.md and HTML with real costs in Extract from URL", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        design_md: {
          type: "design_md",
          mode: "design",
          credits: 5,
          includesEnrichment: true,
          availableCredits: 50,
          planName: "Free",
          activeJobs: 0,
          concurrentJobsLimit: 1,
        },
        html: {
          type: "html",
          mode: "html",
          credits: 2,
          includesEnrichment: false,
          availableCredits: 50,
          planName: "Free",
          activeJobs: 0,
          concurrentJobsLimit: 1,
        },
      }),
    );

    renderWithRouter(<TemplateTypeDialog open onClose={() => {}} onSelect={() => {}} />);
    const dialog = await screen.findByRole("dialog", { name: "New template" });
    fireEvent.click(within(dialog).getByRole("button", { name: /Extract from URL/i }));

    expect(await screen.findByText(/5 credits/i)).toBeDefined();
    expect(within(dialog).getByRole("radio", { name: /DESIGN\.md/i })).toBeDefined();
    expect(within(dialog).getByRole("radio", { name: /HTML/i })).toBeDefined();
    expect(within(dialog).queryByText(/Crawl Website/i)).toBeNull();
    expect(within(dialog).queryByText(/Scrape Images/i)).toBeNull();
    expect(
      (within(dialog).getByRole("button", { name: /Start extraction/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("renders ActiveCreationsSection only when active operations exist", async () => {
    const empty = renderWithRouter(<ActiveCreationsSection items={[]} />);
    expect(empty.container.querySelector("section")).toBeNull();
    cleanup();

    const item: TemplateCreationIntentSummary = makeIntent();
    renderWithRouter(<ActiveCreationsSection items={[item]} />);
    expect(await screen.findByText("Active creation")).toBeDefined();
    expect(screen.getByText("example.org")).toBeDefined();
    expect(screen.getByRole("link", { name: "View progress" })).toBeDefined();
  });

  it("renders distinct progress, success, extraction failure, and ingestion failure states", async () => {
    renderWithRouter(
      <TemplateCreationProgressView initialIntent={makeIntent()} />,
      "/admin/templates/creating/intent-1",
    );
    expect(await screen.findByText("Preparing template draft")).toBeDefined();
    expect(screen.getByText(/Leaving this page will not cancel/i)).toBeDefined();
    cleanup();

    renderWithRouter(
      <TemplateCreationProgressView
        initialIntent={makeIntent({
          status: "completed",
          templateId: "tpl-99",
          templateName: "Example Draft",
        })}
      />,
      "/admin/templates/creating/intent-1",
    );
    expect(await screen.findByText("Template draft created")).toBeDefined();
    expect(screen.getByRole("link", { name: /Review template/i })).toBeDefined();
    cleanup();

    renderWithRouter(
      <TemplateCreationProgressView
        initialIntent={makeIntent({
          status: "extraction_failed",
          scrapeStatus: "failed",
          retryAllowed: true,
          retryCreditCost: 2,
          scrapeMetadata: { errorDetail: "CAPTURE_FAILED" },
        })}
      />,
      "/admin/templates/creating/intent-1",
    );
    expect(await screen.findByText("Extraction couldn't be completed.")).toBeDefined();
    expect(screen.getByText(/reserves 2 credits/i)).toBeDefined();
    expect(screen.getByRole("button", { name: /Retry extraction/i })).toBeDefined();
    cleanup();

    renderWithRouter(
      <TemplateCreationProgressView
        initialIntent={makeIntent({
          status: "ingestion_failed",
          scrapeStatus: "completed",
          failureMessage: "Storage temporarily unavailable.",
        })}
      />,
      "/admin/templates/creating/intent-1",
    );
    expect(await screen.findByText("Extraction completed")).toBeDefined();
    expect(screen.getByText("Template draft couldn't be prepared.")).toBeDefined();
    expect(screen.getByRole("button", { name: /Retry draft creation/i })).toBeDefined();
  });
});
