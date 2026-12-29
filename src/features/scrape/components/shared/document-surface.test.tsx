// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "~/config/copy";
import { DocumentSurface } from "./document-surface";

const LABELS = {
  filename: "document.md",
  toolbarLabel: "Document actions",
  renderedLabel: "Rendered document",
  sourceLabel: "Markdown source",
  copyLabel: "Copy document",
  copiedLabel: "Document copied",
  downloadLabel: "Download document",
  downloadStartedLabel: "Download started.",
  copyFailedLabel: "Copy failed.",
  downloadFailedLabel: "Download failed.",
};

afterEach(cleanup);

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async (_text: string) => undefined) },
  });
});

describe("DocumentSurface", () => {
  it("mounts the source view only when Source is selected", () => {
    render(<DocumentSurface markdown={"# Title\n\nBody"} {...LABELS} />);
    expect(screen.getByTestId("markdown-document-view")).toBeDefined();
    expect(screen.queryByTestId("markdown-source-view")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Markdown source" }));
    expect(screen.getByTestId("markdown-source-view")).toBeDefined();
    expect(screen.getByRole("tab", { name: "Markdown source" }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("shows the complete multi-thousand-line source and copies/downloads the original", async () => {
    const lines = Array.from({ length: 4_100 }, (_, index) => `line ${index + 1} value`);
    const markdown = `${lines.join("\n")}\n`;
    const blobSpy = vi.spyOn(globalThis, "Blob");
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock"),
      revokeObjectURL: vi.fn(),
    });
    render(<DocumentSurface markdown={markdown} {...LABELS} />);
    fireEvent.click(screen.getByRole("tab", { name: "Markdown source" }));
    const source = screen.getByTestId("markdown-source-view");
    const rows = source.querySelectorAll(".md-source__line");
    expect(rows).toHaveLength(4_101);
    expect(rows[0]?.querySelector(".md-source__number")?.textContent).toBe("1");
    expect(rows[4_099]?.querySelector(".md-source__number")?.textContent).toBe("4100");
    expect(rows[4_099]?.querySelector(".md-source__text")?.textContent).toContain("line 4100");
    expect(rows[4_100]?.querySelector(".md-source__text")?.textContent).toBe("\u00a0");

    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    fireEvent.click(screen.getByRole("button", { name: LABELS.copyLabel }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(markdown));

    fireEvent.click(screen.getByRole("button", { name: LABELS.downloadLabel }));
    expect(blobSpy).toHaveBeenCalledWith([markdown], {
      type: "text/markdown;charset=utf-8",
    });
  });

  it("does not present an empty document as successfully rendered", () => {
    render(<DocumentSurface markdown={"  \n"} {...LABELS} />);
    expect(screen.getByText(copy.documentViewer.empty)).toBeDefined();
    expect(
      (screen.getByRole("button", { name: LABELS.copyLabel }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: LABELS.downloadLabel }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
