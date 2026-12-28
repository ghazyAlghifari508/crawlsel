// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScrapeMetadata } from "~/db/schema";
import { buildDesignModel } from "~/features/scrape/services/design/model";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import { renderDesignMd } from "~/features/scrape/utils/design/md-render";
import { DesignResultView, resolveInspector } from "./design-result-view";

const MODEL = buildFixtureModel();
const DOCUMENT = renderDesignMd(MODEL, { enrichmentUnavailable: true });

function makeDetail(
  options: {
    designMd?: string;
    visualEvidence?: ValidatedVisualEvidence | null;
    metadata?: Partial<ScrapeMetadata>;
    document?: Partial<NonNullable<ScrapeDetail["document"]>> | null;
  } = {},
): ScrapeDetail {
  const metadata: ScrapeMetadata = {
    mode: "design",
    stage: "completed",
    progress: 100,
    aiEnrichment: "unavailable",
    aiEnrichmentDetail: "AI enrichment is not configured.",
    aiEnrichmentAttempts: 0,
    ...options.metadata,
  };
  const visual = options.visualEvidence === undefined ? FIXTURE : options.visualEvidence;
  if (visual !== null) metadata.visualEvidence = visual;
  const document =
    options.document === null
      ? null
      : {
          id: "doc-1",
          version: 1,
          modelVersion: 2,
          designMd: options.designMd ?? DOCUMENT,
          createdAt: "2026-12-20T00:00:00.000Z",
          ...options.document,
        };
  return {
    id: "s1",
    sourceUrl: "https://acme.example/pricing",
    domain: "acme.example",
    title: "Acme Pricing",
    mode: "design",
    status: "completed",
    metadata,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:01.000Z",
    artifacts: [],
    images: [],
    pages: [],
    crawlScope: null,
    document,
  };
}

function multiCaptureEvidence(): ValidatedVisualEvidence {
  const mobile = structuredClone(FIXTURE);
  mobile.viewport = { width: 390, height: 844 };
  mobile.colorScheme = "light";
  for (const entry of mobile.elements) {
    if (entry.role === "cta") entry.properties["border-radius"] = "16px";
    if (entry.role === "h1") entry.properties["font-size"] = "32px";
  }
  return {
    ...FIXTURE,
    colorScheme: "light",
    settings: {
      viewport: "both",
      theme: "light",
      depth: "standard",
      focus: "complete",
      codeReference: "both",
    },
    additionalViews: [mobile],
  };
}

function darkCapture(): ValidatedVisualEvidence {
  const dark = structuredClone(FIXTURE);
  dark.colorScheme = "dark";
  for (const entry of dark.elements) {
    entry.properties["background-color"] = "rgb(0, 0, 0)";
    entry.properties.color = "rgb(255, 255, 255)";
  }
  return dark;
}

const fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async (_text: string) => undefined) },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DesignResultView", () => {
  it("renders the model-backed split inspector and canonical DESIGN.md actions", async () => {
    render(<DesignResultView detail={makeDetail()} />);
    expect(screen.getByRole("heading", { name: "Acme" })).toBeDefined();
    expect(screen.getByRole("link", { name: "https://acme.example/pricing" })).toBeDefined();
    for (const name of [
      "Colors",
      "Type Scale",
      "Typeface Inspector",
      "Spacing & Shapes",
      "Component Patterns",
      "Surfaces",
      "Elevation",
      "Design Guidelines",
      "Measurement Limitations",
    ]) {
      expect(screen.getAllByRole("heading", { name }).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(MODEL.colors[0]?.value ?? "missing").length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: /Rendered/ })).toBeDefined();
    expect(screen.getByRole("tab", { name: /Source/ })).toBeDefined();
    const sourceTab = screen.getByRole("tab", { name: /Source/ });
    fireEvent.click(sourceTab);
    const sourcePanel = document.getElementById(sourceTab.getAttribute("aria-controls") ?? "");
    expect(sourcePanel?.textContent).toBe(DOCUMENT);

    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    fireEvent.click(screen.getByRole("button", { name: "Copy DESIGN.md" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(DOCUMENT));
    expect(await screen.findByText("DESIGN.md copied")).toBeDefined();

    const blobSpy = vi.spyOn(globalThis, "Blob");
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock"),
      revokeObjectURL: vi.fn(),
    });
    fireEvent.click(screen.getByRole("button", { name: "Download DESIGN.md" }));
    expect(blobSpy).toHaveBeenCalledWith([DOCUMENT], {
      type: "text/markdown;charset=utf-8",
    });
    expect(await screen.findByText("DESIGN.md download started.")).toBeDefined();
  });

  it("renders Markdown safely and never executes hostile content", () => {
    const hostile = [
      "# Hostile",
      "",
      "<script>window.__owned = true; alert(1)</script>",
      "",
      "[bad](javascript:alert(1)) [good](https://example.com)",
      "",
      '<img src="x" onerror="alert(1)">',
    ].join("\n");
    const { container } = render(<DesignResultView detail={makeDetail({ designMd: hostile })} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    const links = Array.from(container.querySelectorAll(".design-markdown a"));
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("https://example.com/");
    expect(container.textContent).toContain("<script>");
  });

  it("falls back to the archived parser and labels it unverified", () => {
    const archived = "# Legacy - Style Reference\n\n## Tokens - Colors\n";
    render(<DesignResultView detail={makeDetail({ designMd: archived, visualEvidence: null })} />);
    expect(screen.getAllByText(/parsed from archived text/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Archived: unverified")).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy DESIGN.md" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Download DESIGN.md" })).toBeDefined();
  });

  it("shows honest missing-document state when no DESIGN.md exists", () => {
    render(<DesignResultView detail={makeDetail({ document: null })} />);
    expect(screen.getByText(/does not include a DESIGN\.md document/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Copy DESIGN.md" })).toBeNull();
  });

  it("offers viewport controls only for verified capture contexts and filters both panes", async () => {
    const evidence = multiCaptureEvidence();
    const model = buildDesignModel(evidence);
    const documentText = renderDesignMd(model, { enrichmentUnavailable: true });
    render(
      <DesignResultView
        detail={makeDetail({ designMd: documentText, visualEvidence: evidence })}
      />,
    );
    expect(screen.getByRole("radio", { name: "Desktop" })).toBeDefined();
    expect(screen.getByRole("radio", { name: "Mobile" })).toBeDefined();
    expect(screen.queryByRole("radio", { name: "Tablet" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Dark" })).toBeNull();
    expect(screen.getByText(/Measured context: Desktop 1440x900/)).toBeDefined();

    fireEvent.click(screen.getByRole("radio", { name: "Mobile" }));
    expect(screen.getByText(/Measured context: Mobile 390x844/)).toBeDefined();
    expect(
      screen.getByText(
        /Preview filtered to Mobile\. Copy and download always use the complete DESIGN\.md\./,
      ),
    ).toBeDefined();
    expect(screen.getAllByText("32px").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/Capture 2: 390x844, browser preference light/).length,
    ).toBeGreaterThan(0);

    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    fireEvent.click(screen.getByRole("button", { name: "Copy DESIGN.md" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(documentText));
  });

  it("offers themes only when both appearances were observed and explains unverified requests", () => {
    const light = structuredClone(FIXTURE);
    light.colorScheme = "light";
    const evidence: ValidatedVisualEvidence = {
      ...light,
      settings: {
        viewport: "desktop",
        theme: "both",
        depth: "standard",
        focus: "complete",
        codeReference: "both",
      },
      additionalViews: [darkCapture()],
    };
    const model = buildDesignModel(evidence);
    const documentText = renderDesignMd(model, { enrichmentUnavailable: true });
    const { rerender } = render(
      <DesignResultView
        detail={makeDetail({ designMd: documentText, visualEvidence: evidence })}
      />,
    );
    expect(screen.getByRole("tab", { name: "Light" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Dark" })).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: "Dark" }));
    expect(screen.getByRole("tab", { name: "Dark" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(/Preview filtered to Dark/)).toBeDefined();

    const unverifiedEvidence: ValidatedVisualEvidence = {
      ...structuredClone(FIXTURE),
      colorScheme: "light",
      settings: {
        viewport: "desktop",
        theme: "dark",
        depth: "standard",
        focus: "complete",
        codeReference: "both",
      },
    };
    const unverifiedModel = buildDesignModel(unverifiedEvidence);
    const unverifiedDocument = renderDesignMd(unverifiedModel, {
      enrichmentUnavailable: true,
    });
    rerender(
      <DesignResultView
        detail={makeDetail({
          designMd: unverifiedDocument,
          visualEvidence: unverifiedEvidence,
        })}
      />,
    );
    expect(screen.queryByRole("tab", { name: "Dark" })).toBeNull();
    expect(screen.getByText("The dark theme could not be verified for this result.")).toBeDefined();
  });

  it("reports enrichment status honestly and retries without recapturing", async () => {
    const onRefresh = vi.fn(async () => undefined);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, status: "unavailable", document: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    render(<DesignResultView detail={makeDetail()} onRefresh={onRefresh} />);
    expect(
      screen.getByText("Design measurements are available. AI analysis couldn't be completed."),
    ).toBeDefined();
    // Stored failure diagnostics stay out of the user interface.
    expect(screen.queryByText("AI enrichment is not configured.")).toBeNull();
    const retry = screen.getByRole("button", { name: "Retry AI analysis" });
    fireEvent.click(retry);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/scrape/s1/enrich", { method: "POST" }),
    );
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(
        "AI analysis couldn't be completed. The existing DESIGN.md was preserved.",
      ),
    ).toBeDefined();
  });

  it("hides retry after applied enrichment or exhausted retries", () => {
    const { rerender } = render(
      <DesignResultView
        detail={makeDetail({
          metadata: { aiEnrichment: "applied", aiEnrichmentDetail: undefined },
        })}
      />,
    );
    expect(screen.getByText("AI analysis applied.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Retry AI analysis" })).toBeNull();

    rerender(
      <DesignResultView
        detail={makeDetail({
          metadata: { aiEnrichment: "unavailable", aiEnrichmentAttempts: 2 },
        })}
      />,
    );
    expect(screen.getByText("The AI analysis retry limit has been reached.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Retry AI analysis" })).toBeNull();
  });

  it("opens the AI agent dialog and switches mobile tabs", async () => {
    render(<DesignResultView detail={makeDetail()} />);
    const inspectorTab = screen.getByRole("tab", { name: "Inspector" });
    const designTab = screen.getByRole("tab", { name: "DESIGN.md" });
    expect(inspectorTab.getAttribute("aria-selected")).toBe("true");
    fireEvent.click(designTab);
    expect(designTab.getAttribute("aria-selected")).toBe("true");
    expect(inspectorTab.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Use with AI agent" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Use with AI agent" })).toBeDefined();
    const prompt = within(dialog).getByLabelText(/implementation prompt/i) as HTMLTextAreaElement;
    expect(prompt.value).toContain("https://acme.example/pricing");
    expect(prompt.value).toContain(DOCUMENT);
    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    fireEvent.click(within(dialog).getByRole("button", { name: "Copy prompt" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("resolveInspector", () => {
  it("labels capture-backed evidence observed and archived text unverified", () => {
    const observed = resolveInspector(FIXTURE, DOCUMENT);
    expect(observed.source).toBe("observed");
    expect(observed.model.verification).toBe("observed");
    expect(resolveInspector(undefined, "# Legacy\n").source).toBe("unverified");
    expect(resolveInspector(FIXTURE, "# Wrong document\n").source).toBe("unverified");
  });
});
