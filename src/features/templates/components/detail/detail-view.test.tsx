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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { templatesCopy } from "~/config/copy-templates";
import type { CatalogTemplate } from "~/features/templates/types/catalog";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { TemplateDetailView } from "./detail-view";
import { buildTemplateCopyPrompt, COPY_PROMPT_MAX_CHARS } from "./prompt";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const DESIGN_MD = `# Paper Lantern\n\n## Colors\n\n| Name | Value |\n| --- | --- |\n| Ink | #1d1b16 |\n`;

const relatedTemplate: CatalogTemplate = {
  id: "tpl-related",
  slug: "related-template",
  type: "design_md",
  name: "Related Template",
  shortDescription: "Another published design system.",
  category: "saas",
  tags: ["saas"],
  thumbnail: {
    url: "/api/templates/related-template/thumbnail?v=r1",
    width: 1200,
    height: 750,
    alt: "Related Template thumbnail",
  },
  favicon: null,
};

const presentation: TemplateDesignPresentation = {
  schemaVersion: 2,
  origin: "parsed",
  overview: {
    name: "Paper Lantern",
    summary: "A quiet reading surface with one amber accent.",
    visualIdentity: "Warm paper with crisp ink contrast.",
    appearance: "light",
    origin: "document",
  },
  colors: {
    entries: [
      {
        id: "c-paper",
        name: "Paper",
        authoredValue: "#faf7f0",
        role: "Page background",
        group: "surface",
      },
      {
        id: "c-amber",
        name: "Amber",
        authoredValue: "oklch(0.62 0.17 55 / 0.85)",
        usage: "Primary action",
        group: "brand",
      },
    ],
    groups: [
      { key: "surface", label: "Surface", colorIds: ["c-paper"] },
      { key: "brand", label: "Brand", colorIds: ["c-amber"] },
    ],
  },
  typography: {
    fonts: [
      {
        id: "font-inter",
        family: "Inter",
        authoredStack: "Inter, system-ui, sans-serif",
        category: "sans-serif",
        weights: ["400", "600"],
        usage: "Body copy",
      },
      {
        id: "font-newsreader",
        family: "Newsreader",
        authoredStack: "Newsreader, Georgia, serif",
        category: "serif",
        usage: "Headings",
      },
    ],
    scale: [
      {
        id: "type-display",
        name: "Display",
        role: "Page title",
        fontFamily: "Inter, system-ui, sans-serif",
        fontFamilyRef: "font-inter",
        fontSize: "2.25rem",
        fontWeight: "600",
        lineHeight: "1.15",
        letterSpacing: "-0.02em",
      },
      {
        id: "type-body",
        name: "Body",
        fontFamily: "Newsreader, Georgia, serif",
        fontFamilyRef: "font-newsreader",
        fontSize: "1rem",
        fontWeight: "400",
        lineHeight: "1.6",
      },
    ],
  },
  spacing: {
    baseUnit: "4px",
    scale: [
      { id: "s-1", name: "space-1", authoredValue: "4px", role: "Tight" },
      { id: "s-4", name: "space-4", authoredValue: "16px" },
      { id: "s-rem", name: "space-rem", authoredValue: "1.5rem" },
      { id: "s-zero", name: "space-0", authoredValue: "0" },
    ],
    componentProperties: [
      { id: "cp-1", name: "btn-pad", authoredValue: "8px 14px", componentScope: ".button" },
    ],
  },
  shapes: {
    radii: [
      { id: "r-rounded", name: "Control", authoredValue: "6px", shape: "rounded" },
      { id: "r-pill", name: "Pill", authoredValue: "999px", shape: "pill" },
      { id: "r-circle", name: "Avatar", authoredValue: "50%", shape: "circle" },
    ],
    borders: [{ id: "b-1", name: "Hairline", width: "1px", style: "solid", color: "#e2e0da" }],
  },
  surfaces: {
    surfaces: [
      { id: "sf-1", name: "Canvas", role: "canvas", authoredValue: "#faf7f0" },
      { id: "sf-2", name: "Elevated", role: "elevated", authoredValue: "#ffffff" },
    ],
    elevation: [
      {
        id: "el-1",
        name: "Popover",
        authoredValue: "0 8px 24px rgba(0, 0, 0, 0.12)",
        usage: "Floating layer",
      },
    ],
  },
  components: [
    {
      id: "comp-button",
      name: "Action Button",
      family: "Actions",
      description: "Interactive button combining icon and label.",
      anatomy: [
        { id: "p-container", role: "container", name: "Container" },
        {
          id: "p-icon",
          role: "leading-content",
          name: "Leading Icon",
          parent: "p-container",
          properties: { width: "16px" },
        },
        { id: "p-label", role: "label", name: "Label", parent: "p-container" },
      ],
      containerProperties: { display: "inline-flex" },
      spacing: { padding: "10px 16px", gap: "8px" },
      radius: { "border-radius": "8px" },
      colors: { "background-color": "#1d4ed8", color: "#ffffff" },
      typography: { "font-size": "14px", "font-weight": "600" },
      variants: [
        {
          name: "Small Size",
          kind: "size",
          overrides: { padding: "6px 10px" },
        },
      ],
      states: [{ state: "hover", properties: { "background-color": "#1e40af" } }],
      usageGuidance: ["Use one primary action per view."],
    },
    {
      id: "comp-card",
      name: "Card",
      description: "Container without visual properties.",
      containerProperties: { display: "flex" },
    },
  ],
  layout: [
    {
      name: "Reading column",
      kind: "container",
      value: "65ch",
      scope: "reusable",
      description: "Centered reading measure.",
    },
    {
      name: "Homepage example",
      kind: "grid",
      scope: "example",
      description: "Two-column featured split.",
    },
  ],
  motion: {
    tokens: [
      {
        id: "m-1",
        name: "Fast",
        kind: "duration",
        authoredValue: "150ms",
        isRecommendation: false,
      },
      {
        id: "m-2",
        name: "Standard",
        kind: "duration",
        authoredValue: "300ms",
        isRecommendation: true,
      },
    ],
    guidance: ["Keep transitions short and purposeful."],
  },
  responsive: {
    breakpoints: [{ name: "mobile", authoredValue: "640px" }],
    guidance: [
      {
        category: "navigation",
        text: "Collapse navigation into a drawer.",
        isRecommendation: true,
      },
    ],
  },
  artDirection: {
    iconography: [{ aspect: "Style", description: "Outlined icons at 16px." }],
    imagery: [{ aspect: "Photography", description: "Warm daylight framing." }],
    decorative: ["Background meshes stay non-informative."],
  },
  guidelines: [
    { kind: "do", text: "Keep one primary action per view." },
    { kind: "dont", text: "Do not use amber text on paper below 18px." },
    { kind: "accessibility", text: "Focus outlines meet 3:1 contrast." },
  ],
  implementationGuidance: [
    {
      title: "Agent Guide",
      category: "agent",
      summary: "Apply semantic tokens consistently.",
      examples: [{ language: "css", code: ".button { color: var(--ink); }" }],
    },
  ],
};

function makeDetail(overrides: Partial<TemplateDetail> = {}): TemplateDetail {
  return {
    id: "tpl-main",
    slug: "paper-lantern",
    type: "design_md",
    status: "published",
    name: "Paper Lantern",
    shortDescription: "A quiet reading surface with one amber accent.",
    description: "Longer template description.",
    category: "editorial",
    tags: ["editorial"],
    originalUrl: "https://paper-lantern.example",
    author: { name: "Test Author", url: "https://author.example" },
    license: { id: "CC-BY-4.0", notes: "Attribution required", redistribution: "permitted" },
    publishedAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    thumbnail: {
      url: "/api/templates/paper-lantern/thumbnail?v=t1",
      width: 1200,
      height: 750,
      alt: "Paper Lantern screenshot",
    },
    favicon: null,
    source: {
      artifactId: "art-1",
      fileName: "paper-lantern-DESIGN.md",
      contentType: "text/markdown",
      byteLength: DESIGN_MD.length,
      sha256: "a".repeat(64),
      downloadUrl: "/api/templates/paper-lantern/artifacts/art-1",
      content: DESIGN_MD,
    },
    assets: [],
    related: [relatedTemplate],
    designData: null,
    presentation,
    ...overrides,
  } as TemplateDetail;
}

function renderDetail(detail: TemplateDetail = makeDetail(), path = "/templates/paper-lantern") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const templatesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/templates",
    component: () => <div>Templates catalog</div>,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/templates/$slug",
    component: () => <TemplateDetailView detail={detail} />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([templatesRoute, detailRoute]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(<RouterProvider router={router} />);
}

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function stubClipboard(writeText = vi.fn(async (_text: string) => undefined)) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

beforeEach(() => {
  stubMatchMedia(true);
  stubClipboard();
});

describe("TemplateDetailView desktop split", () => {
  it("renders documentation on the left, source on the right, and no fabricated sections", async () => {
    const { container } = renderDetail();

    expect(await screen.findByRole("heading", { name: "Paper Lantern" })).toBeDefined();
    const panels = container.querySelectorAll("[data-tpl-panel]");
    expect(panels).toHaveLength(2);
    expect(panels[0]?.getAttribute("data-tpl-panel")).toBe("docs");
    expect(panels[1]?.getAttribute("data-tpl-panel")).toBe("source");

    const docs = screen.getByLabelText(templatesCopy.detail.visualDocumentationLabel);
    expect(within(docs).getByRole("img", { name: "Paper Lantern screenshot" })).toBeDefined();
    expect(within(docs).getByRole("link", { name: /Source website/ })).toBeDefined();
    expect(within(docs).getByText(/CC-BY-4.0/)).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Colors" })).toBeDefined();
    expect(within(docs).getByText("oklch(0.62 0.17 55 / 0.85)")).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Typography" })).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Font families" })).toBeDefined();
    expect(
      within(docs).getAllByText("Preview uses a locally available fallback font.").length,
    ).toBeGreaterThan(0);
    expect(within(docs).getByRole("heading", { name: "Spacing" })).toBeDefined();
    expect(within(docs).getByText("Component spacing")).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Border radius" })).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Surfaces & elevation" })).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Components" })).toBeDefined();
    expect(within(docs).getAllByText("Action Button").length).toBeGreaterThan(0);
    expect(within(docs).getByRole("heading", { name: "Card" })).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Layout" })).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Motion & responsive" })).toBeDefined();
    expect(within(docs).getByRole("heading", { name: "Design guidelines" })).toBeDefined();
    expect(within(docs).getAllByText("Keep one primary action per view.").length).toBeGreaterThan(
      0,
    );
    expect(
      within(docs).getByRole("heading", { name: templatesCopy.detail.relatedTitle }),
    ).toBeDefined();
    expect(within(docs).getByRole("link", { name: /Related Template/ })).toBeDefined();

    const source = screen.getByLabelText(templatesCopy.detail.sourceRegionLabel);
    expect(source.querySelectorAll(".md-source__line")).toHaveLength(
      DESIGN_MD.split(/\r?\n/).length,
    );
    expect(
      within(source).getByRole("button", { name: templatesCopy.detail.copyDesign }),
    ).toBeDefined();
  });

  it("omits missing categories without placeholder headings", async () => {
    const partial = makeDetail({
      presentation: {
        schemaVersion: 2,
        origin: "parsed",
        colors: {
          entries: [{ id: "c-1", name: "Ink", authoredValue: "#111111" }],
        },
      },
      related: [],
    });
    const { container } = renderDetail(partial);

    expect(await screen.findByRole("heading", { name: "Colors" })).toBeDefined();
    const docs = screen.getByLabelText(templatesCopy.detail.visualDocumentationLabel);
    for (const heading of [
      "Typography",
      "Spacing",
      "Border radius",
      "Components",
      "Design guidelines",
    ]) {
      expect(within(docs).queryByRole("heading", { name: heading })).toBeNull();
    }
    expect(
      within(docs).queryByRole("heading", { name: templatesCopy.detail.relatedTitle }),
    ).toBeNull();
    expect(container.querySelector("[data-tpl-panel]")).toBeDefined();
  });

  it("shows the design-unavailable note while preserving source access", async () => {
    const detail = makeDetail({ presentation: null });
    renderDetail(detail);

    expect(await screen.findByText(templatesCopy.detail.designUnavailable)).toBeDefined();
    expect(screen.getByTestId("template-source-viewer")).toBeDefined();
  });
});

describe("TemplateDetailView copy split-button and download", () => {
  it("defaults to Copy DESIGN.md, opens the mode menu, and copies the complete source", async () => {
    const writeText = stubClipboard();
    renderDetail();

    const primary = await screen.findByRole("button", { name: templatesCopy.detail.copyDesign });
    fireEvent.click(primary);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(DESIGN_MD));
    expect(await screen.findByRole("button", { name: templatesCopy.detail.copied })).toBeDefined();
    await waitFor(
      () =>
        expect(screen.getByRole("button", { name: templatesCopy.detail.copyDesign })).toBeDefined(),
      { timeout: 2500 },
    );

    const chevron = screen.getByRole("button", { name: templatesCopy.detail.copyModeLabel });
    fireEvent.click(chevron);
    const menu = await screen.findByRole("menu");
    const promptOption = within(menu).getByRole("menuitemradio", {
      name: templatesCopy.detail.copyPrompt,
    });
    fireEvent.click(promptOption);
    expect(screen.getByRole("button", { name: templatesCopy.detail.copyPrompt })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: templatesCopy.detail.copyPrompt }));
    await waitFor(() =>
      expect(writeText).toHaveBeenLastCalledWith(
        buildTemplateCopyPrompt({
          templateName: "Paper Lantern",
          fileName: "paper-lantern-DESIGN.md",
          designMd: DESIGN_MD,
        }),
      ),
    );
  });

  it("reports clipboard failure without success feedback", async () => {
    stubClipboard(vi.fn(async () => Promise.reject(new Error("denied"))));
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: templatesCopy.detail.copyDesign }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByText(templatesCopy.detail.copyFailed)).toBeDefined();
    expect(screen.queryByRole("button", { name: templatesCopy.detail.copied })).toBeNull();
  });

  it("downloads the original artifact through the authorized endpoint", async () => {
    const blob = new Blob([DESIGN_MD], { type: "text/markdown" });
    const fetchMock = vi.fn(async () => new Response(blob, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: templatesCopy.detail.download }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/templates/paper-lantern/artifacts/art-1", {
        credentials: "same-origin",
      }),
    );
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());
    expect(createObjectURL).toHaveBeenCalled();
  });

  it("reports download failure honestly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("missing", { status: 404 })),
    );
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: templatesCopy.detail.download }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByText(templatesCopy.detail.downloadFailed)).toBeDefined();
  });

  it("copies individual authored color values", async () => {
    const writeText = stubClipboard();
    renderDetail();

    const docs = await screen.findByLabelText(templatesCopy.detail.visualDocumentationLabel);
    const copyColor = within(docs).getByRole("button", {
      name: templatesCopy.detail.copyTokenValue("oklch(0.62 0.17 55 / 0.85)"),
    });
    fireEvent.click(copyColor);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("oklch(0.62 0.17 55 / 0.85)"));
  });

  it("copies a download-only source in full instead of truncating it", async () => {
    const markdown = `# Large source\n\n${"line\n".repeat(400)}`;
    const writeText = stubClipboard();
    const fetchMock = vi.fn(async () => new Response(markdown, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const detail = makeDetail({
      source: {
        artifactId: "art-large",
        fileName: "paper-lantern-DESIGN.md",
        contentType: "text/markdown",
        byteLength: markdown.length,
        sha256: "c".repeat(64),
        downloadUrl: "/api/templates/paper-lantern/artifacts/art-large",
        content: null,
      },
    });
    renderDetail(detail);

    expect(await screen.findByText(templatesCopy.detail.sourceDownloadOnly)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: templatesCopy.detail.copyDesign }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/templates/paper-lantern/artifacts/art-large", {
        credentials: "same-origin",
      }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(markdown));
  });
});

describe("TemplateDetailView large source and responsive switcher", () => {
  it("windows long Markdown without changing line numbers or the artifact", async () => {
    const lines = Array.from({ length: 600 }, (_, index) => `line ${index + 1} value`);
    const longSource = `${lines.join("\n")}\n`;
    const detail = makeDetail({
      source: {
        artifactId: "art-long",
        fileName: "paper-lantern-DESIGN.md",
        contentType: "text/markdown",
        byteLength: longSource.length,
        sha256: "b".repeat(64),
        downloadUrl: "/api/templates/paper-lantern/artifacts/art-long",
        content: longSource,
      },
    });
    renderDetail(detail);

    const source = await screen.findByLabelText(templatesCopy.detail.sourceRegionLabel);
    const renderedRows = source.querySelectorAll(".md-source__line");
    expect(renderedRows.length).toBeLessThan(600);
    expect(renderedRows[0]?.getAttribute("data-line")).toBe("1");
    expect(renderedRows[0]?.querySelector(".md-source__number")?.textContent).toBe("1");
    expect(source.textContent).toContain("line 1 value");
  });

  it("switches panels on narrow layouts and restores each view's page offset", async () => {
    stubMatchMedia(false);
    let pageScroll = 0;
    const scrollTo = vi.fn((options: ScrollToOptions) => {
      pageScroll = options.top ?? 0;
    });
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => pageScroll });
    vi.stubGlobal("scrollTo", scrollTo);
    renderDetail();

    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      templatesCopy.detail.documentationTab,
      templatesCopy.detail.sourceTab,
    ]);
    pageScroll = 240;
    fireEvent.click(screen.getByRole("tab", { name: templatesCopy.detail.sourceTab }));
    expect(screen.queryByLabelText(templatesCopy.detail.visualDocumentationLabel)).toBeNull();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
    pageScroll = 120;
    fireEvent.click(screen.getByRole("tab", { name: templatesCopy.detail.documentationTab }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 240 });
  });
});

describe("buildTemplateCopyPrompt", () => {
  it("is deterministic, includes the complete document, and forbids framework/content lock-in", () => {
    const prompt = buildTemplateCopyPrompt({
      templateName: "Paper Lantern",
      fileName: "paper-lantern-DESIGN.md",
      designMd: DESIGN_MD,
    });
    expect(prompt).toBe(
      buildTemplateCopyPrompt({
        templateName: "Paper Lantern",
        fileName: "paper-lantern-DESIGN.md",
        designMd: DESIGN_MD,
      }),
    );
    expect(prompt).toContain("--- BEGIN DESIGN.MD ---");
    expect(prompt).toContain(DESIGN_MD);
    expect(prompt).toContain("--- END DESIGN.MD ---");
    expect(prompt).toMatch(/not product content/i);
    expect(prompt).toMatch(/do not force a particular frontend framework/i);
  });

  it("references the downloadable filename instead of truncating oversized documents", () => {
    const huge = "x".repeat(COPY_PROMPT_MAX_CHARS + 100);
    const prompt = buildTemplateCopyPrompt({
      templateName: "Paper Lantern",
      fileName: "paper-lantern-DESIGN.md",
      designMd: huge,
    });
    expect(prompt).toContain("paper-lantern-DESIGN.md");
    expect(prompt).toMatch(/download and read that file in full/i);
    expect(prompt).not.toContain(huge);
    expect(prompt).not.toContain("--- BEGIN DESIGN.MD ---");
  });
});
