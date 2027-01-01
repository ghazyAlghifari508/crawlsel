// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { templatesCopy } from "~/config/copy-templates";
import { TemplateCatalogGrid } from "~/features/templates/components/catalog-grid";
import { TemplateCatalogPagination } from "~/features/templates/components/catalog-pagination";
import { TemplateCatalogSkeleton } from "~/features/templates/components/catalog-pending";
import {
  TemplateCatalogEmpty,
  TemplateCatalogError,
} from "~/features/templates/components/catalog-states";
import { TemplateCatalogToolbar } from "~/features/templates/components/catalog-toolbar";
import type { CatalogTemplate } from "~/features/templates/types/catalog";
import type { TemplateCatalogSearch } from "~/features/templates/types/catalog-search";

afterEach(() => {
  cleanup();
});

const longDescription = "A launch-ready marketing site with a measured type scale.";

const liveTemplate: CatalogTemplate = {
  id: "tpl-1",
  slug: "paper-lantern",
  type: "design_md",
  name: "Paper Lantern",
  shortDescription: longDescription,
  category: "editorial",
  tags: ["editorial"],
  thumbnail: {
    url: "/api/templates/paper-lantern/thumbnail?v=a1",
    width: 1200,
    height: 750,
    alt: "Paper Lantern thumbnail",
  },
  favicon: null,
};

function renderCatalog(ui: ReactNode, initialEntry = "/templates") {
  const rootRoute = createRootRoute();
  const catalogRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/templates",
    validateSearch: (search: Record<string, unknown>) => search,
    component: () => ui,
  });
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/templates/$slug",
    component: () => <div>Template detail</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([catalogRoute]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("template catalog grid", () => {
  it("makes the whole item one link with its real thumbnail metadata", async () => {
    renderCatalog(<TemplateCatalogGrid items={[liveTemplate]} />);

    const link = await screen.findByRole("link", { name: /Paper Lantern/ });
    expect(link.getAttribute("href")).toBe("/templates/paper-lantern");

    const image = within(link).getByRole("img", { name: "Paper Lantern thumbnail" });
    expect(image.getAttribute("src")).toBe("/api/templates/paper-lantern/thumbnail?v=a1");
    expect(image.getAttribute("width")).toBe("1200");
    expect(image.getAttribute("height")).toBe("750");
    expect(image.getAttribute("loading")).toBe("eager");

    // No nested controls and no per-item action the catalog cannot offer yet.
    expect(within(link).queryByRole("button")).toBeNull();
    expect(screen.queryByText(/copy/i)).toBeNull();
    expect(screen.queryByText(/download/i)).toBeNull();
    expect(screen.queryByText(templatesCopy.types.design_md)).toBeNull();
  });

  it("keeps a neutral frame when a template has no thumbnail", async () => {
    renderCatalog(<TemplateCatalogGrid items={[{ ...liveTemplate, thumbnail: null }]} />);

    const link = await screen.findByRole("link", { name: /Paper Lantern/ });
    expect(within(link).queryByRole("img")).toBeNull();
  });

  it("lazy-loads everything after the first row", async () => {
    const items = Array.from({ length: 4 }, (_, index) => ({
      ...liveTemplate,
      id: `tpl-${index}`,
      slug: `template-${index}`,
      name: `Template ${index}`,
    }));
    renderCatalog(<TemplateCatalogGrid items={items} />);

    const links = await screen.findAllByRole("link", { name: /Template \d/ });
    const loading = links.map((link) => within(link).getByRole("img").getAttribute("loading"));
    expect(loading).toEqual(["eager", "eager", "eager", "lazy"]);
  });
});

describe("template catalog states", () => {
  it("distinguishes an unpublished catalog from a filter that matched nothing", async () => {
    const search: TemplateCatalogSearch = { type: "html", page: 1 };
    renderCatalog(<TemplateCatalogEmpty search={search} filtered={false} />);

    expect(await screen.findByRole("heading", { name: templatesCopy.empty.title })).toBeDefined();
    expect(screen.getByText(templatesCopy.empty.description)).toBeDefined();
    expect(screen.queryByRole("link", { name: templatesCopy.noResults.action })).toBeNull();
  });

  it("offers to clear filters while keeping the selected type", async () => {
    const search: TemplateCatalogSearch = {
      type: "html",
      category: "agency",
      q: "studio",
      page: 1,
    };
    renderCatalog(<TemplateCatalogEmpty search={search} filtered={true} />);

    const clear = await screen.findByRole("link", { name: templatesCopy.noResults.action });
    expect(clear.getAttribute("href")).toBe("/templates?type=html");
  });

  it("reports a failed query as an error with a working retry", async () => {
    const onRetry = vi.fn();
    renderCatalog(<TemplateCatalogError onRetry={onRetry} />);

    expect(await screen.findByRole("alert")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: templatesCopy.error.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("reserves the final grid and loads no screenshot while pending", async () => {
    const { container } = renderCatalog(<TemplateCatalogSkeleton />);

    expect(await screen.findByRole("status")).toBeDefined();
    expect(container.querySelectorAll("li")).toHaveLength(6);
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });
});

describe("template catalog pagination", () => {
  it("links every page and keeps the active filter in each link", async () => {
    const search: TemplateCatalogSearch = { type: "html", category: "saas", page: 2 };
    renderCatalog(<TemplateCatalogPagination search={search} pageCount={3} />);

    const current = await screen.findByText("2", { selector: "[aria-current]" });
    expect(current.getAttribute("aria-current")).toBe("page");

    expect(
      screen.getByRole("link", { name: templatesCopy.pagination.previous }).getAttribute("href"),
    ).toBe("/templates?type=html&category=saas");
    expect(
      screen.getByRole("link", { name: templatesCopy.pagination.next }).getAttribute("href"),
    ).toBe("/templates?type=html&category=saas&page=3");
    expect(
      screen.getByRole("link", { name: templatesCopy.pagination.page(3) }).getAttribute("href"),
    ).toBe("/templates?type=html&category=saas&page=3");
  });

  it("renders nothing for a single page", () => {
    const { container } = renderCatalog(
      <TemplateCatalogPagination search={{ type: "html", page: 1 }} pageCount={1} />,
    );
    expect(container.querySelector("nav")).toBeNull();
  });
});

describe("template catalog toolbar", () => {
  it("marks the selected type and keeps other filters on the switch link", async () => {
    const search: TemplateCatalogSearch = {
      type: "html",
      category: "agency",
      q: "studio",
      page: 2,
    };
    renderCatalog(
      <TemplateCatalogToolbar search={search} />,
      "/templates?type=html&category=agency&q=studio&page=2",
    );

    const nav = within(await screen.findByRole("navigation", { name: templatesCopy.types.label }));
    const html = nav.getByRole("link", { name: templatesCopy.types.html });
    const design = nav.getByRole("link", { name: templatesCopy.types.design_md });

    expect(html.getAttribute("aria-current")).toBe("page");
    expect(design.getAttribute("aria-current")).toBeNull();
    // Switching type keeps the filters and returns to the first page.
    expect(design.getAttribute("href")).toBe("/templates?category=agency&q=studio");
  });

  it("offers a clear action only while a query is present", async () => {
    const { unmount } = renderCatalog(
      <TemplateCatalogToolbar search={{ type: "html", page: 1 }} />,
    );
    expect(
      await screen.findByRole("searchbox", { name: templatesCopy.search.label }),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: templatesCopy.search.clear })).toBeNull();

    unmount();
    renderCatalog(
      <TemplateCatalogToolbar search={{ type: "html", q: "studio", page: 1 }} />,
      "/templates?q=studio",
    );
    expect(await screen.findByRole("button", { name: templatesCopy.search.clear })).toBeDefined();
  });
});
