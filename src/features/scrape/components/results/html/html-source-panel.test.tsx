// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlSourcePanel } from "~/features/scrape/components/results/html/html-source-panel";
import {
  SCRAPE_HTML_FORMAT_MAX_BYTES,
  SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT,
  SCRAPE_HTML_SOURCE_ROW_HEIGHT,
} from "~/features/scrape/types/limits";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("HtmlSourcePanel", () => {
  it("allows template readers to reach the final original line beyond the bounded scroll canvas", async () => {
    const pageSize = Math.floor(SCRAPE_HTML_SOURCE_MAX_DOM_HEIGHT / SCRAPE_HTML_SOURCE_ROW_HEIGHT);
    const original = `<!doctype html><html><body>\n${"\n".repeat(pageSize - 1)}<p>Last line</p></body></html>`;
    render(
      <HtmlSourcePanel
        hasSourceArtifact
        active
        complete
        fill
        sourceState="ready"
        sourceHtml={original}
        sourceError={null}
        onRetry={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Next lines" }));
    expect(screen.getByText("Last line")).toBeDefined();
    expect(screen.getByTestId("html-source-row").getAttribute("data-line")).toBe(
      String(pageSize + 1),
    );
    expect(screen.getByRole("button", { name: "Next lines" }).hasAttribute("disabled")).toBe(true);
  });
  it("skips auto-formatting above SCRAPE_HTML_FORMAT_MAX_BYTES and keeps Original accessible", async () => {
    const oversized = `<!DOCTYPE html><html><body>${"a".repeat(SCRAPE_HTML_FORMAT_MAX_BYTES + 16)}</body></html>`;
    render(
      <HtmlSourcePanel
        hasSourceArtifact
        active
        sourceState="ready"
        sourceHtml={oversized}
        sourceError={null}
        onRetry={() => undefined}
      />,
    );

    const formattedBtn = await screen.findByRole("button", { name: "Formatted" });
    const originalBtn = screen.getByRole("button", { name: "Original" });
    expect(formattedBtn.hasAttribute("disabled")).toBe(true);
    expect(originalBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("html-source-line-count").textContent).toBe("1 line");
    expect(screen.getByTestId("html-source-body").getAttribute("data-virtualized")).toBe("true");
    expect(
      screen.getByRole("button", {
        name: "Original source shown (automatic formatting skipped for files over 3 MB).",
      }),
    ).toBeDefined();
  });

  it("lets the user switch to Original without waiting and preserves that choice after formatting finishes", async () => {
    const minified =
      "<!DOCTYPE html><html><head><title>T</title></head><body><main><p>One</p><p>Two</p></main></body></html>";
    render(
      <HtmlSourcePanel
        hasSourceArtifact
        active
        sourceState="ready"
        sourceHtml={minified}
        sourceError={null}
        onRetry={() => undefined}
      />,
    );

    const originalBtn = screen.getByRole("button", { name: "Original" });
    fireEvent.click(originalBtn);
    expect(originalBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("html-source-line-count").textContent).toBe("1 line");

    const formattedBtn = screen.getByRole("button", { name: "Formatted" });
    await waitFor(() => expect(formattedBtn.hasAttribute("disabled")).toBe(false));
    expect(originalBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("html-source-line-count").textContent).toBe("1 line");

    fireEvent.click(formattedBtn);
    expect(formattedBtn.getAttribute("aria-pressed")).toBe("true");
    const countText = screen.getByTestId("html-source-line-count").textContent ?? "";
    expect(Number(countText.replace(/[^\d]/g, ""))).toBeGreaterThan(5);
  });

  it("shows Original source with a concise notice when worker formatting fails or times out", async () => {
    let terminated = false;
    class FailingWorker {
      private listeners = new Map<string, Array<(event: MessageEvent<unknown>) => void>>();
      addEventListener(type: string, handler: (event: MessageEvent<unknown>) => void) {
        const list = this.listeners.get(type) ?? [];
        list.push(handler);
        this.listeners.set(type, list);
      }
      postMessage(data: { id: number; html: string }) {
        const handlers = this.listeners.get("message") ?? [];
        queueMicrotask(() => {
          const event = new MessageEvent("message", {
            data: {
              id: data.id,
              result: {
                status: "failed",
                reason: "timeout",
                originalBytes: data.html.length,
              },
            },
          });
          for (const handler of handlers) handler(event);
        });
      }
      terminate() {
        terminated = true;
      }
    }
    vi.stubGlobal("Worker", FailingWorker);

    const minified = "<div><span>Safe text</span></div>";
    render(
      <HtmlSourcePanel
        hasSourceArtifact
        active
        sourceState="ready"
        sourceHtml={minified}
        sourceError={null}
        onRetry={() => undefined}
      />,
    );

    const originalBtn = await screen.findByRole("button", { name: "Original" });
    await waitFor(() => expect(originalBtn.getAttribute("aria-pressed")).toBe("true"));
    expect(screen.getByRole("button", { name: "Formatted" }).hasAttribute("disabled")).toBe(true);
    expect(
      screen.getByRole("button", { name: "Original source shown (formatting timed out)." }),
    ).toBeDefined();
    expect(screen.getByText("Safe text")).toBeDefined();
    expect(screen.queryByText(/Showing a bounded preview/)).toBeNull();
    expect(terminated).toBe(true);
  });

  it("renders malicious markup strictly as inert text without executing or injecting elements", async () => {
    const malicious =
      '<!DOCTYPE html><html><body><script>window.__xssRan=true</script><img src=x onerror="window.__xssRan=true"></body></html>';
    const { container } = render(
      <HtmlSourcePanel
        hasSourceArtifact
        active
        sourceState="ready"
        sourceHtml={malicious}
        sourceError={null}
        onRetry={() => undefined}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Formatted" }).getAttribute("aria-pressed")).toBe(
        "true",
      ),
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(Reflect.get(window, "__xssRan")).toBeUndefined();
  });
});
