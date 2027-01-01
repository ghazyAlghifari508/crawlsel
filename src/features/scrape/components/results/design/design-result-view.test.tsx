// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScrapeMetadata } from "~/db/schema";
import { buildDesignModel } from "~/features/scrape/services/design/model";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { buildFixtureModel, FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import { renderDesignMd } from "~/features/scrape/utils/design/md-render";
import {
  PUBLIC_DESIGN_DOCUMENT_VERSION,
  renderPublicDesignMd,
} from "~/features/scrape/utils/design/public-document";
import { DesignResultView, resolveDesignModel } from "./design-result-view";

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
    aiEnrichmentDetail: "unknown_value internal validator failure",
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
  it("defaults to DESIGN.md without Style Inspector or anchor navigation", async () => {
    render(<DesignResultView detail={makeDetail()} />);

    const designTab = screen.getByRole("tab", { name: "DESIGN.md" });
    const tokensTab = screen.getByRole("tab", { name: "Design tokens" });
    expect(designTab.getAttribute("aria-selected")).toBe("true");
    expect(tokensTab.getAttribute("aria-selected")).toBe("false");
    expect(screen.queryByText("Style Inspector")).toBeNull();
    expect(screen.queryByRole("navigation", { name: /style reference/i })).toBeNull();

    // Icon-only segmented control inside one toolbar.
    const renderedTab = screen.getByRole("tab", { name: "Rendered document" });
    const sourceTab = screen.getByRole("tab", { name: "Markdown source" });
    expect(renderedTab.textContent).toBe("");
    expect(sourceTab.textContent).toBe("");
    expect(renderedTab.getAttribute("aria-selected")).toBe("true");

    fireEvent.click(sourceTab);
    expect(sourceTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("markdown-source-view").textContent).toContain(
      DOCUMENT.split("\n")[0] ?? "",
    );
    expect(fetchMock).not.toHaveBeenCalled();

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

  it("switches to Design tokens with keyboard navigation and preserves tab across updates", () => {
    const { rerender } = render(<DesignResultView detail={makeDetail()} />);
    const designTab = screen.getByRole("tab", { name: "DESIGN.md" });
    const tokensTab = screen.getByRole("tab", { name: "Design tokens" });
    fireEvent.keyDown(designTab, { key: "ArrowRight" });
    expect(tokensTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("heading", { name: "Colors" })).toBeDefined();
    expect(screen.getAllByText(MODEL.colors[0]?.value ?? "missing").length).toBeGreaterThan(0);

    rerender(
      <DesignResultView
        detail={makeDetail({
          metadata: { aiEnrichment: "applied", aiEnrichmentDetail: undefined },
        })}
      />,
    );
    expect(tokensTab.getAttribute("aria-selected")).toBe("true");
  });

  it("reads the same public document and canonical tokens without exposing raw browser evidence", async () => {
    const evidence: ValidatedVisualEvidence = {
      ...FIXTURE,
      version: 2,
      elements: FIXTURE.elements.map((element, index) => ({
        ...element,
        context: { nodeId: index + 1, tag: "div", x: 0, y: 0, states: {} },
      })),
    };
    const model = buildDesignModel(evidence);
    const language = model.language;
    const designMd = renderPublicDesignMd(model);
    if (!language) throw new Error("Expected canonical language");
    const paint = language.views[0]?.paints[0];
    if (!paint) throw new Error("Expected a paint token");
    render(
      <DesignResultView
        detail={makeDetail({
          visualEvidence: null,
          document: {
            designMd,
            designLanguage: language,
            modelVersion: PUBLIC_DESIGN_DOCUMENT_VERSION,
          },
          metadata: { hasDesignEvidence: true },
        })}
      />,
    );
    expect(screen.getByRole("heading", { name: "Color System" })).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: "Markdown source" }));
    expect(screen.getByTestId("markdown-source-view").textContent).toContain("## Color System");
    const writeText = navigator.clipboard.writeText;
    fireEvent.click(screen.getByRole("button", { name: "Copy DESIGN.md" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(designMd));
    const blobSpy = vi.spyOn(globalThis, "Blob");
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:mock"), revokeObjectURL: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Download DESIGN.md" }));
    expect(blobSpy).toHaveBeenCalledWith([designMd], { type: "text/markdown;charset=utf-8" });
    expect(screen.getByRole("button", { name: "Retry AI analysis" })).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: "Design tokens" }));
    expect(screen.getByRole("heading", { name: "Colors" })).toBeDefined();
    expect(screen.getAllByText(paint.value).length).toBeGreaterThan(0);
  });

  it("handles missing or mismatched evidence without fabricating tokens", () => {
    const archived =
      "# Legacy - Style Reference\n\n| Role | Value |\n| --- | --- |\n| Primary | `#123456` |\n";
    render(<DesignResultView detail={makeDetail({ designMd: archived, visualEvidence: null })} />);
    expect(screen.getByRole("button", { name: "Copy DESIGN.md" })).toBeDefined();
    const tokensTab = screen.getByRole("tab", { name: "Design tokens" });
    fireEvent.click(tokensTab);
    const tokensPanel = document.getElementById(tokensTab.getAttribute("aria-controls") ?? "");
    expect(tokensPanel).not.toBeNull();
    if (tokensPanel) {
      expect(
        within(tokensPanel).getByText("Structured design tokens are unavailable"),
      ).toBeDefined();
      expect(within(tokensPanel).queryByText("#123456")).toBeNull();
    }
  });

  it("keeps Design tokens usable when Markdown document is missing", () => {
    render(<DesignResultView detail={makeDetail({ document: null })} />);
    expect(screen.getByText(/does not include a DESIGN\.md document/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Copy DESIGN.md" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Design tokens" }));
    expect(screen.getByRole("heading", { name: "Colors" })).toBeDefined();
  });

  it("shows empty state when both document and evidence are missing", () => {
    render(<DesignResultView detail={makeDetail({ document: null, visualEvidence: null })} />);
    expect(screen.getByText(/does not include a DESIGN\.md document/i)).toBeDefined();
    expect(screen.queryByRole("tab", { name: "Design tokens" })).toBeNull();
  });

  it("renders enrichment status cleanly and retries via FIX-02 endpoint", async () => {
    const onRefresh = vi.fn(async () => undefined);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, status: "unavailable", document: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const { container, rerender } = render(
      <DesignResultView detail={makeDetail()} onRefresh={onRefresh} />,
    );
    expect(
      screen.getByText("Design measurements are available. AI analysis couldn't be completed."),
    ).toBeDefined();
    expect(screen.queryByText(/unknown_value/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry AI analysis" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/scrape/s1/enrich", { method: "POST" }),
    );
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(
        "AI analysis couldn't be completed. The existing DESIGN.md was preserved.",
      ),
    ).toBeDefined();

    rerender(
      <DesignResultView
        detail={makeDetail({
          metadata: { aiEnrichment: "applied", aiEnrichmentDetail: undefined },
        })}
      />,
    );
    expect(container.querySelector(".design-enrichment-notice")).toBeNull();
    expect(
      screen.queryByText("Design measurements are available. AI analysis couldn't be completed."),
    ).toBeNull();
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

    const futureLease = new Date(Date.now() + 60_000).toISOString();
    rerender(
      <DesignResultView
        detail={makeDetail({
          metadata: {
            aiEnrichment: "unavailable",
            aiEnrichmentState: "running",
            aiEnrichmentLeaseExpiresAt: futureLease,
          },
        })}
      />,
    );
    expect(screen.getByText("AI analysis is currently running for this extraction.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Retry AI analysis" })).toBeNull();
  });

  it("opens the Use with AI agent dialog and handles clipboard failures cleanly", async () => {
    render(<DesignResultView detail={makeDetail()} />);
    fireEvent.click(screen.getByRole("button", { name: "Use with AI agent" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Use with AI agent" })).toBeDefined();
    const prompt = within(dialog).getByLabelText(/implementation prompt/i) as HTMLTextAreaElement;
    expect(prompt.value).toContain("https://acme.example/pricing");
    expect(prompt.value).toContain(DOCUMENT);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn(async () => {
          throw new Error("blocked");
        }),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy DESIGN.md" }));
    expect(await screen.findByRole("alert")).toBeDefined();
  });
});

describe("resolveDesignModel", () => {
  it("verifies evidence against document when present and allows standalone evidence when document is empty", () => {
    expect(resolveDesignModel(FIXTURE, DOCUMENT)).not.toBeNull();
    expect(resolveDesignModel(FIXTURE, "# Wrong document\n")).toBeNull();
    expect(resolveDesignModel(FIXTURE, "")).not.toBeNull();
    expect(resolveDesignModel(null, DOCUMENT)).toBeNull();
  });
});
