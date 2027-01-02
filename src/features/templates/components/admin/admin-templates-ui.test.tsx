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
import {
  buildPublicationChecklist,
  formatByteSize,
  slugifyTemplateName,
} from "~/features/templates/components/admin/admin-template-utils";
import { AdminTemplatesView } from "~/features/templates/components/admin/admin-templates-view";
import { TemplateEditor } from "~/features/templates/components/admin/template-editor";
import {
  areFormsEqual,
  emptyTemplateForm,
  validateEditorForm,
} from "~/features/templates/components/admin/template-editor-form";
import type { AdminTemplate, AdminTemplatePage } from "~/features/templates/types/admin";

afterEach(cleanup);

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
      path: "/admin/templates/new",
      component: () => (initialEntry === "/admin/templates/new" ? <>{ui}</> : <div>New</div>),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/templates/$templateId/edit",
      component: () => (initialEntry.endsWith("/edit") ? <>{ui}</> : <div>Edit</div>),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/admin/templates/$templateId/preview",
      component: () => (initialEntry.endsWith("/preview") ? <>{ui}</> : <div>Preview</div>),
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  return render(<RouterProvider router={router} />);
}

function makeTemplate(overrides: Partial<AdminTemplate> = {}): AdminTemplate {
  const now = new Date("2027-01-02T00:00:00.000Z");
  return {
    id: "tpl-1",
    slug: "calm-editor",
    type: "design_md",
    name: "Calm Editor",
    shortDescription: "Minimal editorial guide.",
    description: null,
    category: "editorial",
    tags: ["minimal"],
    originalUrl: null,
    authorName: null,
    authorUrl: null,
    licenseId: "MIT",
    licenseNotes: null,
    redistribution: "permitted",
    redistributionNote: "Original fixture.",
    thumbnailAlt: null,
    status: "draft",
    sourceScrapeId: null,
    createdBy: "admin-1",
    updatedBy: "admin-1",
    createdAt: now,
    updatedAt: now,
    publishedAt: null,
    deletedAt: null,
    artifacts: [],
    ...overrides,
  };
}

describe("admin template helpers", () => {
  it("slugifies names, formats byte sizes, and validates form invariants", () => {
    expect(slugifyTemplateName("  Studio Mono & Grid!  ")).toBe("studio-mono-grid");
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2 KB");
    expect(formatByteSize(1_572_864)).toBe("1.5 MB");

    const form = emptyTemplateForm();
    expect(validateEditorForm(form)).toMatchObject({
      name: "Enter a template name.",
      slug: "Enter a URL slug.",
    });
    expect(
      validateEditorForm({
        ...form,
        name: "Valid",
        slug: "valid-slug",
        originalUrl: "javascript:alert(1)",
      }),
    ).toMatchObject({ originalUrl: "Use a valid http:// or https:// URL." });
    expect(areFormsEqual(form, emptyTemplateForm())).toBe(true);
  });

  it("maps real server publication issues into checklist rows", () => {
    const unsaved = buildPublicationChecklist("design_md", [], false);
    expect(unsaved.every((item) => !item.complete)).toBe(true);

    const blocked = buildPublicationChecklist(
      "html",
      [
        { code: "MISSING_THUMBNAIL", message: "Upload the thumbnail artifact." },
        {
          code: "MISSING_REDISTRIBUTION_EVIDENCE",
          message: "Record why redistribution is permitted.",
        },
      ],
      true,
    );
    expect(blocked.find((r) => r.key === "general")?.complete).toBe(true);
    expect(blocked.find((r) => r.key === "screenshot")?.complete).toBe(false);
    expect(blocked.find((r) => r.key === "license")?.complete).toBe(false);
  });
});

describe("AdminTemplatesView", () => {
  it("shows empty state and opens New template type selection dialog", async () => {
    const empty: AdminTemplatePage = {
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      pageCount: 0,
      hasAny: false,
    };
    renderWithRouter(<AdminTemplatesView data={empty} />);

    expect(await screen.findByText("No templates yet")).toBeDefined();
    const newButton = screen.getAllByRole("button", { name: /New template/i })[0];
    if (!newButton) throw new Error("Expected New template button");
    fireEvent.click(newButton);
    const dialog = await screen.findByRole("dialog", { name: "New template" });
    expect(within(dialog).getByRole("button", { name: /Upload files/i })).toBeDefined();
    expect(within(dialog).getByRole("button", { name: /From extraction/i })).toBeDefined();
    expect(within(dialog).getByRole("button", { name: /Extract from URL/i })).toBeDefined();
    fireEvent.click(within(dialog).getByRole("button", { name: /Upload files/i }));
    expect(await within(dialog).findByRole("button", { name: /DESIGN\.md/i })).toBeDefined();
    expect(within(dialog).getByRole("button", { name: /HTML/i })).toBeDefined();
  });

  it("shows contextual row actions matching draft vs published state", async () => {
    const page: AdminTemplatePage = {
      items: [
        makeTemplate({ id: "t-draft", name: "Draft Item", status: "draft" }),
        makeTemplate({
          id: "t-pub",
          name: "Live Item",
          status: "published",
          slug: "live-item",
          publishedAt: new Date("2027-01-02T00:00:00.000Z"),
        }),
      ],
      total: 2,
      page: 1,
      pageSize: 10,
      pageCount: 1,
      hasAny: true,
    };
    renderWithRouter(<AdminTemplatesView data={page} />);

    expect(await screen.findByText("Draft Item")).toBeDefined();
    expect(screen.getByText("Live Item")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Draft Item" }));
    const draftMenu = await screen.findByRole("menu", { name: "Actions for Draft Item" });
    expect(within(draftMenu).getByRole("menuitem", { name: "Publish" })).toBeDefined();
    expect(within(draftMenu).getByRole("menuitem", { name: "Delete" })).toBeDefined();
    expect(within(draftMenu).queryByRole("menuitem", { name: "Unpublish" })).toBeNull();
    expect(within(draftMenu).queryByRole("menuitem", { name: "View published" })).toBeNull();

    fireEvent.keyDown(draftMenu, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Actions for Live Item" }));
    const pubMenu = await screen.findByRole("menu", { name: "Actions for Live Item" });
    expect(within(pubMenu).getByRole("menuitem", { name: /View published/i })).toBeDefined();
    expect(within(pubMenu).getByRole("menuitem", { name: "Unpublish" })).toBeDefined();
    expect(within(pubMenu).queryByRole("menuitem", { name: "Publish" })).toBeNull();
    expect(within(pubMenu).queryByRole("menuitem", { name: "Delete" })).toBeNull();
  });

  it("renders locked published state inside TemplateEditor", async () => {
    const published = makeTemplate({
      status: "published",
      publishedAt: new Date("2027-01-02T00:00:00.000Z"),
    });
    renderWithRouter(
      <TemplateEditor
        mode="edit"
        type="design_md"
        initialData={{
          template: published,
          publicationIssues: [],
          designReview: null,
          archiveInfo: null,
          previewAvailable: true,
        }}
      />,
      "/admin/templates/tpl-1/edit",
    );

    expect(await screen.findByRole("button", { name: "Unpublish" })).toBeDefined();
    expect(screen.getByRole("link", { name: /View published template/i })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  });
});
