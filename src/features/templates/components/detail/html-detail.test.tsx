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
import type { TemplateDetail } from "~/features/templates/types/detail";
import { HtmlTemplateDetail } from "./html-detail";
import { buildHtmlCopyPrompt } from "./html-prompt";
import { calculateTemplateViewport } from "./template-preview-frame";

const HTML = "<!doctype html><html><body><main>Original example</main></body></html>";
const detail: Extract<TemplateDetail, { type: "html" }> = {
  id: "html-example",
  slug: "html-example",
  type: "html",
  status: "published",
  name: "Example",
  shortDescription: null,
  description: null,
  category: null,
  tags: [],
  originalUrl: null,
  author: null,
  license: { id: null, notes: null, redistribution: "permitted" },
  publishedAt: null,
  updatedAt: "",
  thumbnail: null,
  favicon: null,
  assets: [],
  related: [],
  package: null,
  previewAvailable: true,
  source: {
    artifactId: "source",
    fileName: "example.html",
    contentType: "text/html",
    byteLength: HTML.length,
    sha256: "a".repeat(64),
    downloadUrl: "/api/templates/html-example/artifacts/source",
    content: HTML,
  },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(value = detail) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const catalog = createRoute({
    getParentRoute: () => root,
    path: "/templates",
    component: () => <div>Catalog</div>,
  });
  const route = createRoute({
    getParentRoute: () => root,
    path: "/templates/$slug",
    component: () => <HtmlTemplateDetail detail={value} />,
  });
  return render(
    <RouterProvider
      router={createRouter({
        routeTree: root.addChildren([catalog, route]),
        history: createMemoryHistory({ initialEntries: ["/templates/html-example"] }),
      })}
    />,
  );
}

describe("HTML template detail", () => {
  it("fits each actual viewport while preserving selected device, iframe identity and source", async () => {
    const fetch = vi.fn(async () => new Response(HTML));
    vi.stubGlobal("fetch", fetch);
    const writeText = vi.fn(async (_value: string) => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    mount();
    const frame = await screen.findByTitle("Example website preview");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.style.width).toBe("1440px");
    fireEvent.click(screen.getByRole("button", { name: "Tablet" }));
    expect(frame.style.width).toBe("768px");
    fireEvent.click(screen.getByRole("button", { name: "Mobile" }));
    expect(frame.style.width).toBe("390px");
    fireEvent.click(screen.getByRole("button", { name: "Code" }));
    expect(screen.getByRole("button", { name: "Code" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Code" }));
    expect(screen.getByTitle("Example website preview")).toBe(frame);
    expect(screen.getByRole("button", { name: "Mobile" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Expand preview" }));
    expect(screen.getByRole("button", { name: "Exit expanded preview" })).toBeDefined();
    fireEvent.keyDown(screen.getByRole("button", { name: "Exit expanded preview" }), {
      key: "Escape",
    });
    expect(screen.getByRole("button", { name: "Expand preview" })).toBeDefined();
    expect(
      screen.getByRole("link", { name: "Open preview in new tab" }).getAttribute("rel"),
    ).toContain("noopener");
    fireEvent.click(screen.getByRole("button", { name: "Copy HTML" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(HTML));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retains original actions if preview fails and retries only the preview", async () => {
    const fetch = vi.fn(async () => new Response("Unavailable", { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    mount();
    expect(await screen.findByText("Website preview is unavailable.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy HTML" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Download HTML" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Retry preview" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("loads a large original once for code and copy, and offers a file-reference prompt", async () => {
    if (!detail.source) throw new Error("Fixture source missing");
    const original = `\uFEFF<!doctype html><html><body><pre>${"Long source line\n".repeat(100000)}</pre></body></html>`;
    const large = {
      ...detail,
      previewAvailable: false,
      source: {
        ...detail.source,
        byteLength: new TextEncoder().encode(original).byteLength,
        content: null,
      },
    };
    const fetch = vi.fn(async () => new Response(original));
    vi.stubGlobal("fetch", fetch);
    const writeText = vi.fn(async (_value: string) => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    mount(large);
    fireEvent.click(await screen.findByRole("button", { name: "Copy HTML" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(original));
    fireEvent.click(screen.getByRole("button", { name: "Code" }));
    expect(await screen.findByTestId("html-source-panel")).toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Copy format" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Copy prompt" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy prompt" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining("example.html")),
    );
  }, 20_000);

  it("calculates a bounded presentation scale and references files for large prompts", () => {
    expect(calculateTemplateViewport(720, 400, "Desktop")).toMatchObject({
      viewportWidth: 1440,
      viewportHeight: 800,
      scale: 0.5,
      width: 720,
      height: 400,
    });
    expect(calculateTemplateViewport(800, 600, "Tablet")).toMatchObject({
      viewportWidth: 768,
      scale: 1,
      width: 768,
    });
    expect(calculateTemplateViewport(320, 500, "Mobile").width).toBeLessThanOrEqual(320);
    expect(buildHtmlCopyPrompt(detail)).toContain(HTML);
    if (!detail.source) throw new Error("Fixture source missing");
    const large = { ...detail, source: { ...detail.source, content: "x".repeat(70_000) } };
    expect(buildHtmlCopyPrompt(large)).toContain("example.html");
    expect(buildHtmlCopyPrompt(large)).not.toContain("--- BEGIN HTML ---");
  });
});
