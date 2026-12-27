// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HtmlResultView } from "~/features/scrape/components/results/html/html-result-view";
import { useHtmlPreview } from "~/features/scrape/hooks/use-html-preview";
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

describe("useHtmlPreview", () => {
  it("refreshes by re-reading the stored artifact only, reinitializing the document", async () => {
    let reads = 0;
    respond = () => htmlResponse(`<html><body>read ${++reads}</body></html>`);
    const { result } = renderHook(() => useHtmlPreview("s1", "a-preview"));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    const first = result.current.revision;

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.html).toContain("read 2"));
    expect(result.current.revision).toBeGreaterThan(first);
    expect(fetchMock.mock.calls.map((call) => [call[0], call[1]?.method ?? "GET"])).toEqual([
      ["/api/scrape/s1/preview", "GET"],
      ["/api/scrape/s1/preview", "GET"],
    ]);
  });
});

describe("HtmlResultView", () => {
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

    const sourceTab = screen.getByRole("tab", { name: /HTML Source/ });
    fireEvent.click(sourceTab);
    expect(sourceTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: /Visual/ }).getAttribute("aria-selected")).toBe("false");
    await waitFor(() =>
      expect(screen.getAllByTestId("html-source-row").length).toBeGreaterThanOrEqual(1),
    );
    expect(screen.getByText("Source loaded")).toBeDefined();
    const sourceCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/scrape/s1/artifact/a-html",
    );
    expect(sourceCall).toBeDefined();

    fireEvent.keyDown(sourceTab, { key: "Home" });
    expect(screen.getByRole("tab", { name: /Visual/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("shows only a real screenshot when no safe preview exists, and renders no fake options", async () => {
    const { rerender } = render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    const image = await screen.findByTestId("html-result-screenshot");
    expect(image.getAttribute("src")).toBe("/api/scrape/s1/artifact/a-shot");
    expect(image.getAttribute("alt")).toBe("Screenshot of example.com");
    expect(screen.queryByTestId("html-result-preview-frame")).toBeNull();
    expect(screen.queryByRole("button", { name: "DOM" })).toBeNull();
    expect(
      screen.getByRole("link", { name: /Download screenshot example\.com-page-screenshot\.jpg/ }),
    ).toBeDefined();

    rerender(<HtmlResultView detail={detail([HTML_ARTIFACT])} />);
    expect(screen.queryByTestId("html-result-screenshot")).toBeNull();
    expect(screen.getByText(/No visual preview is available for this extraction/)).toBeDefined();
    expect(screen.queryByRole("link", { name: /Download screenshot/ })).toBeNull();
  });

  it("offers DOM and screenshot selection only when both representations exist", async () => {
    respond = (url) =>
      url === "/api/scrape/s1/preview"
        ? htmlResponse("<html><body><h1>Preview DOM</h1></body></html>")
        : htmlResponse("missing", 404);
    render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    await screen.findByTestId("html-result-preview-frame");
    const domButton = screen.getByRole("button", { name: "DOM" });
    const screenshotButton = screen.getByRole("button", { name: "Screenshot" });
    expect(domButton.getAttribute("aria-pressed")).toBe("true");
    expect(screenshotButton.getAttribute("aria-pressed")).toBe("false");

    const frame = screen.getByTestId("html-result-preview-frame");
    fireEvent.click(screenshotButton);
    expect(screenshotButton.getAttribute("aria-pressed")).toBe("true");
    expect(domButton.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("html-result-screenshot").getAttribute("src")).toBe(
      "/api/scrape/s1/artifact/a-shot",
    );
    expect(frame.closest("[hidden]")).not.toBeNull();

    fireEvent.click(domButton);
    // Switching views keeps the parsed document instead of remounting it.
    expect(screen.getByTestId("html-result-preview-frame")).toBe(frame);
    expect(frame.closest("[hidden]")).toBeNull();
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
    expect(screen.getByText(/3 assets exceeded the preview limits/)).toBeDefined();
  });

  it("falls back to the screenshot when preview loading fails and retries on demand", async () => {
    let previewCalls = 0;
    respond = (url) => {
      if (url === "/api/scrape/s1/preview") {
        previewCalls += 1;
        return previewCalls === 1
          ? htmlResponse('{"error":"Preview could not be prepared."}', 500)
          : htmlResponse("<html><body><h1>Recovered preview</h1></body></html>");
      }
      return htmlResponse("missing", 404);
    };
    render(
      <HtmlResultView detail={detail([HTML_ARTIFACT, PREVIEW_ARTIFACT, SCREENSHOT_ARTIFACT])} />,
    );
    await screen.findByTestId("html-result-screenshot");
    expect(screen.getByText(/Interactive preview could not be loaded/)).toBeDefined();
    expect(screen.getByText("Preview could not be prepared.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "DOM" })).toBeNull();
    expect(screen.queryByTestId("html-result-preview-frame")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    const frame = await screen.findByTestId("html-result-preview-frame");
    expect(frame.getAttribute("srcdoc")).toContain("Recovered preview");
    expect(previewCalls).toBe(2);
    expect(screen.getByRole("button", { name: "DOM" })).toBeDefined();
  });

  it("copies the complete source while rendering a bounded preview", async () => {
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
    expect(screen.getAllByTestId("html-source-row")).toHaveLength(3000);
    expect(screen.getByText(/Showing 3000 of 3005 lines/)).toBeDefined();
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
    fireEvent.click(screen.getByRole("tab", { name: /HTML Source/ }));
    const panel = await screen.findByRole("tabpanel", { name: /HTML Source/ });
    expect(await within(panel).findByText("Source unavailable.")).toBeDefined();
    fireEvent.click(within(panel).getByRole("button", { name: "Retry" }));
    expect(await within(panel).findByText(/Recovered source/)).toBeDefined();
    expect(sourceCalls).toBe(2);
  });
});
