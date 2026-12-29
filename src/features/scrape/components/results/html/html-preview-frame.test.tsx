// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HtmlPreviewFrame } from "~/features/scrape/components/results/html/html-preview-frame";
import { useHtmlPreview } from "~/features/scrape/hooks/use-html-preview";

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

class MockResizeObserver implements ResizeObserver {
  private readonly callback: ResizeObserverCallback;
  private target: Element | null = null;
  static instances: MockResizeObserver[] = [];

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    MockResizeObserver.instances.push(this);
  }

  observe(target: Element) {
    this.target = target;
  }

  unobserve() {}

  disconnect() {
    this.target = null;
  }

  emitWidth(width: number) {
    if (!this.target) return;
    const rect: DOMRectReadOnly = {
      x: 0,
      y: 0,
      width,
      height: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: 0,
      toJSON: () => ({}),
    };
    const size: ResizeObserverSize = { inlineSize: width, blockSize: 0 };
    const entry: ResizeObserverEntry = {
      target: this.target,
      contentRect: rect,
      borderBoxSize: [size],
      contentBoxSize: [size],
      devicePixelContentBoxSize: [size],
    };
    this.callback([entry], this);
  }
}

beforeEach(() => {
  MockResizeObserver.instances = [];
  respond = () => htmlResponse("not found", 404);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useHtmlPreview", () => {
  it("refreshes by re-reading the stored artifact only and blocks duplicate requests", async () => {
    const pendingRefresh = Promise.withResolvers<Response>();
    let reads = 0;
    respond = () => {
      reads += 1;
      if (reads === 1) return htmlResponse("<html><body>read 1</body></html>");
      return pendingRefresh.promise;
    };
    const { result } = renderHook(() => useHtmlPreview("s1", "a-preview"));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    const first = result.current.revision;

    act(() => {
      result.current.refresh();
      result.current.refresh();
    });
    expect(result.current.refreshing).toBe(true);
    expect(result.current.state).toBe("ready");
    expect(result.current.html).toContain("read 1");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    pendingRefresh.resolve(htmlResponse("<html><body>read 2</body></html>"));
    await waitFor(() => expect(result.current.html).toContain("read 2"));
    expect(result.current.refreshing).toBe(false);
    expect(result.current.revision).toBeGreaterThan(first);
    expect(fetchMock.mock.calls.map((call) => [call[0], call[1]?.method ?? "GET"])).toEqual([
      ["/api/scrape/s1/preview", "GET"],
      ["/api/scrape/s1/preview", "GET"],
    ]);
  });

  it("preserves the previous usable preview when a refresh fails", async () => {
    let reads = 0;
    respond = () => {
      reads += 1;
      if (reads === 1) return htmlResponse("<html><body>stable preview</body></html>");
      if (reads === 2) return htmlResponse('{"error":"Temporary failure."}', 500);
      return htmlResponse("<html><body>reloaded preview</body></html>");
    };
    const { result } = renderHook(() => useHtmlPreview("s1", "a-preview"));
    await waitFor(() => expect(result.current.html).toContain("stable preview"));

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.error).toBe("Temporary failure."));
    expect(result.current.state).toBe("ready");
    expect(result.current.html).toContain("stable preview");
    expect(result.current.refreshing).toBe(false);

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.html).toContain("reloaded preview"));
    expect(result.current.error).toBeNull();
  });

  it("notifies onUnauthenticated when initial load or refresh returns 401", async () => {
    const onUnauthenticated = vi.fn();
    let reads = 0;
    respond = () => {
      reads += 1;
      return reads === 1
        ? htmlResponse("<html><body>initial preview</body></html>")
        : htmlResponse('{"error":"Sign in.","code":"UNAUTHENTICATED"}', 401);
    };
    const { result } = renderHook(() => useHtmlPreview("s1", "a-preview", onUnauthenticated));
    await waitFor(() => expect(result.current.html).toContain("initial preview"));
    expect(onUnauthenticated).not.toHaveBeenCalled();

    act(() => result.current.refresh());
    await waitFor(() => expect(onUnauthenticated).toHaveBeenCalledTimes(1));
    expect(result.current.state).toBe("ready");
    expect(result.current.html).toContain("initial preview");
  });
});

describe("HtmlPreviewFrame", () => {
  it("scales down to fit narrower containers without upscaling beyond 1x", () => {
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    render(
      <HtmlPreviewFrame
        html="<html><body>Responsive check</body></html>"
        title="Preview of example.com"
        viewport={{ width: 1440, height: 900 }}
      />,
    );
    const frame = screen.getByTestId("html-result-preview-frame");
    const observer = MockResizeObserver.instances[0];
    expect(observer).toBeDefined();

    act(() => observer?.emitWidth(720));
    expect(frame.style.width).toBe("1440px");
    expect(frame.style.height).toBe("900px");
    expect(frame.style.transform).toBe("scale(0.5)");
    const canvas = frame.parentElement;
    expect(canvas?.style.width).toBe("720px");
    expect(canvas?.style.height).toBe("450px");
    expect(canvas?.parentElement?.style.height).toBe("450px");

    act(() => observer?.emitWidth(1800));
    expect(frame.style.transform).toBe("scale(1)");
    expect(canvas?.style.width).toBe("1440px");
    expect(canvas?.style.height).toBe("900px");

    // Hidden tab panels emit 0 width; last valid width must be preserved.
    act(() => observer?.emitWidth(0));
    expect(frame.style.transform).toBe("scale(1)");
    expect(canvas?.style.width).toBe("1440px");
  });

  it("falls back to the default desktop viewport when metadata is missing or invalid", () => {
    render(
      <HtmlPreviewFrame
        html="<html><body>Historical</body></html>"
        title="Preview of example.com"
        viewport={{ width: 0, height: Number.NaN }}
      />,
    );
    const frame = screen.getByTestId("html-result-preview-frame");
    expect(frame.style.width).toBe("1440px");
    expect(frame.style.height).toBe("900px");
    expect(frame.style.transform).toBe("scale(1)");
  });
});
