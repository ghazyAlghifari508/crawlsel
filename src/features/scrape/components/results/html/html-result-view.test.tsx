// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HtmlResultView } from "~/features/scrape/components/results/html/html-result-view";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ArtifactKind } from "~/features/scrape/types/results";

function artifact(kind: ArtifactKind, id: string, contentType: string) {
  return {
    id,
    kind,
    contentType,
    byteLength: 120,
    sha256: "a".repeat(64),
    createdAt: "2026-12-20T00:00:00.000Z",
  };
}

function detail(artifacts: ScrapeDetail["artifacts"]): ScrapeDetail {
  return {
    images: [],
    id: "s1",
    sourceUrl: "https://example.com/page",
    domain: "example.com",
    title: "Example Page",
    mode: "html",
    status: "completed",
    metadata: {
      mode: "html",
      stage: "completed",
      progress: 100,
      finalUrl: "https://example.com/page",
    },
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:01.000Z",
    artifacts,
    pages: [],
    crawlScope: null,
    document: null,
  };
}

const HTML_ARTIFACT = artifact("html", "a-html", "text/html");
const PREVIEW_ARTIFACT = artifact("preview_html", "a-preview", "text/html");
const SCREENSHOT_ARTIFACT = artifact("screenshot", "a-shot", "image/jpeg");

function htmlResponse(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

let respond: (url: string) => Promise<Response> | Response;
const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return respond(url);
});

beforeEach(() => {
  respond = () => htmlResponse("not found", 404);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async () => undefined) },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("HtmlResultView", () => {
  it("renders exactly Preview and HTML tabs and four ordered actions without DOM or Screenshot tabs", async () => {
    respond = (url) =>
      url === "/api/scrape/s1/preview"
        ? htmlResponse("<html><body><h1>Safe preview</h1></body></html>")
        : htmlResponse("missing", 404);
    render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    await screen.findByTestId("html-result-preview-frame");

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Preview", "HTML"]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("false");
    expect(screen.queryByRole("button", { name: "DOM" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Screenshot" })).toBeNull();
    expect(screen.queryByTestId("html-result-screenshot")).toBeNull();

    const toolbar = screen.getByRole("toolbar", { name: "HTML result actions" });
    const actionsContainer = toolbar.querySelector(".html-result__actions");
    expect(actionsContainer).not.toBeNull();
    const controls = Array.from(actionsContainer?.querySelectorAll("button, a") ?? []);
    expect(controls.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Refresh preview",
      "Download screenshot example.com-page-screenshot.jpg",
      "Copy HTML",
      "Download HTML example.com-page.html",
    ]);
  });

  it("loads the safe preview into a sandboxed iframe and lazily loads source on demand", async () => {
    const pending = Promise.withResolvers<Response>();
    respond = (url) => {
      if (url === "/api/scrape/s1/preview") return pending.promise;
      if (url === "/api/scrape/s1/artifact/a-html") {
        return htmlResponse("<html><body><p>Source loaded</p></body></html>");
      }
      return htmlResponse("missing", 404);
    };
    render(<HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT])} />);

    expect(screen.getByText("Preparing preview…")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/scrape/s1/preview");

    pending.resolve(htmlResponse("<html><body><h1>Safe preview</h1></body></html>"));
    const frame = await screen.findByTestId("html-result-preview-frame");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("title")).toBe("Preview of example.com");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(frame.getAttribute("srcdoc")).toContain("Safe preview");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const sourceTab = screen.getByRole("tab", { name: "HTML" });
    fireEvent.click(sourceTab);
    expect(sourceTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Preview" }).getAttribute("aria-selected")).toBe(
      "false",
    );
    const disabledRefresh = screen.getByRole("button", { name: "Switch to Preview to refresh" });
    expect(disabledRefresh.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(disabledRefresh);
    expect(
      fetchMock.mock.calls.filter((call) => call[0] === "/api/scrape/s1/preview"),
    ).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getAllByTestId("html-source-row").length).toBeGreaterThanOrEqual(1),
    );
    expect(screen.getByText("Source loaded")).toBeDefined();
    const sourceCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/scrape/s1/artifact/a-html",
    );
    expect(sourceCall).toBeDefined();

    fireEvent.keyDown(sourceTab, { key: "Home" });
    expect(screen.getByRole("tab", { name: "Preview" }).getAttribute("aria-selected")).toBe("true");
  });

  it("reinitializes the stored preview from the toolbar Refresh action without new jobs", async () => {
    let previewReads = 0;
    respond = (url) => {
      if (url === "/api/scrape/s1/preview") {
        previewReads += 1;
        return htmlResponse(`<html><body><h1>Stored ${previewReads}</h1></body></html>`);
      }
      return htmlResponse("missing", 404);
    };
    render(<HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT])} />);
    const initialFrame = await screen.findByTestId("html-result-preview-frame");
    expect(initialFrame.getAttribute("srcdoc")).toContain("Stored 1");

    fireEvent.click(screen.getByRole("button", { name: "Refresh preview" }));
    await waitFor(() =>
      expect(screen.getByTestId("html-result-preview-frame").getAttribute("srcdoc")).toContain(
        "Stored 2",
      ),
    );
    const refreshedFrame = screen.getByTestId("html-result-preview-frame");
    expect(refreshedFrame).not.toBe(initialFrame);
    expect(fetchMock.mock.calls.map((call) => [call[0], call[1]?.method ?? "GET"])).toEqual([
      ["/api/scrape/s1/preview", "GET"],
      ["/api/scrape/s1/preview", "GET"],
    ]);
  });

  it("shows an honest unavailable state for historical results without preview_html and never revives the Screenshot tab", () => {
    const { rerender } = render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("html-result-screenshot")).toBeNull();
    expect(screen.queryByTestId("html-result-preview-frame")).toBeNull();
    expect(screen.queryByRole("button", { name: "DOM" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Screenshot" })).toBeNull();
    expect(screen.getByText(/No preview is available for this extraction/)).toBeDefined();
    expect(
      screen
        .getByRole("button", { name: "No stored preview available" })
        .getAttribute("aria-disabled"),
    ).toBe("true");
    expect(
      screen.getByRole("link", { name: /Download screenshot example\.com-page-screenshot\.jpg/ }),
    ).toBeDefined();

    rerender(<HtmlResultView detail={detail([HTML_ARTIFACT])} />);
    expect(screen.queryByRole("link", { name: /Download screenshot/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "No screenshot available" }).getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("keeps preview accessible and hides duplicate Final URL when a legacy record lacks html", async () => {
    respond = (url) =>
      url === "/api/scrape/s1/preview"
        ? htmlResponse("<html><body><h1>Preview only</h1></body></html>")
        : htmlResponse("missing", 404);
    const legacy = detail([PREVIEW_ARTIFACT]);
    legacy.metadata = { ...legacy.metadata, finalUrl: "https://www.example.com/redirected" };
    render(<HtmlResultView detail={legacy} />);
    await screen.findByTestId("html-result-preview-frame");
    expect(screen.queryByText(/Final URL/)).toBeNull();
    const unavailable = screen.getAllByRole("button", { name: "No HTML source available" });
    expect(unavailable).toHaveLength(2);
    expect(unavailable.every((btn) => btn.getAttribute("aria-disabled") === "true")).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "HTML" }));
    expect(
      screen.getByText("This extraction does not include an HTML source artifact."),
    ).toBeDefined();
  });

  it("notifies onUnauthenticated when source loading returns 401", async () => {
    const onUnauthenticated = vi.fn();
    respond = (url) =>
      url === "/api/scrape/s1/artifact/a-html"
        ? htmlResponse('{"error":"Sign in.","code":"UNAUTHENTICATED"}', 401)
        : htmlResponse("missing", 404);
    render(
      <HtmlResultView detail={detail([HTML_ARTIFACT])} onUnauthenticated={onUnauthenticated} />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "HTML" }));
    await waitFor(() => expect(onUnauthenticated).toHaveBeenCalledTimes(1));
  });

  it("frames the preview at the capture viewport and reports unbuildable assets", async () => {
    respond = (url) =>
      url === "/api/scrape/s1/preview"
        ? htmlResponse("<html><body><h1>Sized</h1></body></html>")
        : htmlResponse("missing", 404);
    const result = detail([HTML_ARTIFACT, PREVIEW_ARTIFACT]);
    result.metadata = {
      ...result.metadata,
      viewport: { width: 1280, height: 720 },
      preview: { source: "snapshot", omittedResources: 3 },
    };
    render(<HtmlResultView detail={result} />);
    const frame = await screen.findByTestId("html-result-preview-frame");
    expect(frame.style.width).toBe("1280px");
    expect(frame.style.height).toBe("720px");
    expect(screen.queryByText(/Scripts, forms, and network requests/)).toBeNull();
    expect(screen.queryByText(/exceeded the preview limits/)).toBeNull();

    const infoTrigger = screen.getByRole("button", {
      name: "Preview information: 3 assets omitted",
    });
    expect(infoTrigger.textContent).toContain("3 assets omitted");
    fireEvent.click(infoTrigger);
    const popover = await screen.findByRole("dialog", { name: "Preview information" });
    expect(popover.textContent).toContain(
      "This preview is isolated for security. Interactive features are disabled.",
    );
    expect(popover.textContent).toContain("3 assets were omitted from this preview.");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Preview information" })).toBeNull(),
    );
  });

  it("opens preview information cleanly without an omitted-assets message when none were omitted", async () => {
    respond = (url) =>
      url === "/api/scrape/s1/preview"
        ? htmlResponse("<html><body><h1>Clean</h1></body></html>")
        : htmlResponse("missing", 404);
    render(<HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT])} />);
    await screen.findByTestId("html-result-preview-frame");
    expect(screen.queryByText(/Scripts, forms, and network requests/)).toBeNull();
    const infoTrigger = screen.getByRole("button", { name: "Preview information" });
    expect(infoTrigger.textContent).toBe("");
    fireEvent.click(infoTrigger);
    const popover = await screen.findByRole("dialog", { name: "Preview information" });
    expect(popover.textContent).toContain(
      "This preview is isolated for security. Interactive features are disabled.",
    );
    expect(popover.textContent).not.toContain("omitted");
  });

  it("preserves the loaded preview on refresh failure and shows an error on initial failure with retry", async () => {
    let previewCalls = 0;
    respond = (url) => {
      if (url === "/api/scrape/s1/preview") {
        previewCalls += 1;
        return previewCalls === 1
          ? htmlResponse('{"error":"Preview could not be prepared."}', 500)
          : previewCalls === 2
            ? htmlResponse("<html><body><h1>Loaded preview</h1></body></html>")
            : previewCalls === 3
              ? htmlResponse('{"error":"Refresh failed."}', 500)
              : htmlResponse("<html><body><h1>Recovered preview</h1></body></html>");
      }
      return htmlResponse("missing", 404);
    };
    render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    expect(await screen.findByText("Preview could not be prepared.")).toBeDefined();
    expect(screen.queryByTestId("html-result-screenshot")).toBeNull();
    expect(screen.queryByTestId("html-result-preview-frame")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    const frame = await screen.findByTestId("html-result-preview-frame");
    expect(frame.getAttribute("srcdoc")).toContain("Loaded preview");

    fireEvent.click(screen.getByRole("button", { name: "Refresh preview" }));
    expect(
      await screen.findByText("Preview could not be refreshed. Showing the previous preview."),
    ).toBeDefined();
    expect(screen.getByText("Refresh failed.")).toBeDefined();
    expect(screen.getByTestId("html-result-preview-frame").getAttribute("srcdoc")).toContain(
      "Loaded preview",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(screen.getByTestId("html-result-preview-frame").getAttribute("srcdoc")).toContain(
        "Recovered preview",
      ),
    );
    expect(previewCalls).toBe(4);
  });

  it("virtualizes large sources without truncating Copy HTML and formats minified HTML with Original toggle", async () => {
    const source = Array.from({ length: 3005 }, (_, index) => `<p>line ${index}</p>`).join("\n");
    respond = (url) =>
      url === "/api/scrape/s1/artifact/a-html"
        ? htmlResponse(source)
        : htmlResponse("missing", 404);
    render(<HtmlResultView detail={detail([HTML_ARTIFACT])} />);
    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;

    fireEvent.click(screen.getByRole("button", { name: "Copy HTML" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(source));
    expect(await screen.findByRole("button", { name: "HTML copied" })).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: "HTML" }));
    expect((await screen.findByTestId("html-source-body")).getAttribute("data-virtualized")).toBe(
      "true",
    );
    expect(screen.getAllByTestId("html-source-row").length).toBeLessThan(3005);
    expect(screen.getByTestId("html-source-line-count").textContent).toBe("3,005 lines");
    expect(screen.queryByText(/Showing a bounded preview/)).toBeNull();

    cleanup();
    const minified =
      "<!DOCTYPE html><html><head><title>Min</title><style>body{margin:0}</style></head><body><main><h1>Hello</h1><p>World</p></main></body></html>";
    respond = (url) =>
      url === "/api/scrape/s1/artifact/a-html"
        ? htmlResponse(minified)
        : htmlResponse("missing", 404);
    render(<HtmlResultView detail={detail([HTML_ARTIFACT])} />);
    fireEvent.click(screen.getByRole("tab", { name: "HTML" }));

    const formattedBtn = await screen.findByRole("button", { name: "Formatted" });
    const originalBtn = screen.getByRole("button", { name: "Original" });
    await waitFor(() => expect(formattedBtn.getAttribute("aria-pressed")).toBe("true"));
    const formattedLineCount = Number(
      (screen.getByTestId("html-source-line-count").textContent ?? "").replace(/[^\d]/g, ""),
    );
    expect(formattedLineCount).toBeGreaterThan(10);
    expect(screen.getByText("margin")).toBeDefined();

    fireEvent.click(originalBtn);
    expect(originalBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("html-source-line-count").textContent).toBe("1 line");
    expect(screen.queryByText(/Showing a bounded preview/)).toBeNull();

    // Copy HTML still copies the exact untouched original minified artifact.
    fireEvent.click(screen.getByRole("button", { name: "Copy HTML" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(minified));
    expect(fetchMock.mock.calls.every((call) => (call[1]?.method ?? "GET") === "GET")).toBe(true);
  });

  it("links HTML and screenshot downloads to real authorized artifact endpoints", () => {
    render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    const htmlLink = screen.getByRole("link", {
      name: /Download HTML example\.com-page\.html/,
    });
    expect(htmlLink.getAttribute("href")).toBe("/api/scrape/s1/artifact/a-html?download=1");
    expect(htmlLink.getAttribute("download")).toBe("example.com-page.html");
    const screenshotLink = screen.getByRole("link", {
      name: /Download screenshot example\.com-page-screenshot\.jpg/,
    });
    expect(screenshotLink.getAttribute("href")).toBe("/api/scrape/s1/artifact/a-shot?download=1");
    expect(screenshotLink.getAttribute("download")).toBe("example.com-page-screenshot.jpg");
  });

  it("reports source load and clipboard failures honestly with retry", async () => {
    respond = (url) =>
      url === "/api/scrape/s1/artifact/a-html"
        ? htmlResponse("<html><body>Retry source</body></html>")
        : htmlResponse("missing", 404);
    const writeText = vi.fn(async () => {
      throw new Error("denied");
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<HtmlResultView detail={detail([HTML_ARTIFACT])} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy HTML" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByText(/Copy failed/)).toBeDefined();

    let sourceCalls = 0;
    respond = (url) => {
      if (url === "/api/scrape/s1/artifact/a-html") {
        sourceCalls += 1;
        return sourceCalls === 1
          ? htmlResponse('{"error":"Source unavailable."}', 500)
          : htmlResponse("<html><body>Recovered source</body></html>");
      }
      return htmlResponse("missing", 404);
    };
    fetchMock.mockClear();
    cleanup();
    render(<HtmlResultView detail={detail([HTML_ARTIFACT])} />);
    fireEvent.click(screen.getByRole("tab", { name: "HTML" }));
    const panel = await screen.findByRole("tabpanel", { name: "HTML" });
    expect(await within(panel).findByText("Source unavailable.")).toBeDefined();
    fireEvent.click(within(panel).getByRole("button", { name: "Retry" }));
    expect(await within(panel).findByText(/Recovered source/)).toBeDefined();
    expect(sourceCalls).toBe(2);
  });
});
