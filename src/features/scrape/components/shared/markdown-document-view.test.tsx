// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownDocumentView } from "./markdown-document-view";

afterEach(cleanup);

describe("MarkdownDocumentView", () => {
  it("renders generated headings, tables, lists, code fences and blockquotes", () => {
    const markdown = [
      "# Acme - Style Reference",
      "",
      "> A crisp ledger console.",
      "",
      "## Foundations / Shared Tokens",
      "",
      "### Colors & Semantic Roles",
      "",
      "| Semantic Role | Value | Confidence |",
      "| --- | --- | --- |",
      "| Primary action | `#155eef` | inferred |",
      "",
      "### Steps",
      "",
      "- **Wrap** the measured value in `code`.",
      "- Keep _emphasis_ scoped.",
      "",
      "1. First step",
      "2. Second step",
      "",
      "```css",
      ":root {",
      "  --color-primary: #155eef;",
      "}",
      "```",
    ].join("\n");
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    expect(container.querySelector("h1")?.textContent).toBe("Acme - Style Reference");
    expect(container.querySelector("h2")?.textContent).toBe("Foundations / Shared Tokens");
    expect(container.querySelector("h3")?.textContent).toBe("Colors & Semantic Roles");
    expect(container.querySelector("blockquote")?.textContent).toContain("crisp ledger");
    expect(container.querySelector("table")).not.toBeNull();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(container.querySelector("td code")?.textContent).toBe("#155eef");
    expect(container.querySelector("strong")?.textContent).toBe("Wrap");
    expect(container.querySelector("em")?.textContent).toBe("emphasis");
    expect(container.querySelectorAll("ul li")).toHaveLength(2);
    expect(container.querySelectorAll("ol li")).toHaveLength(2);
    expect(container.querySelector("pre code")?.textContent).toContain("--color-primary");
  });

  it("never injects raw HTML or executes markdown script/event content", () => {
    const markdown = [
      "# Untrusted",
      "",
      '<script>window.__owned = true; window.alert("x")</script>',
      "",
      '<img src="x" onerror="window.__owned = true">',
      "",
      "<b>not markdown bold</b>",
      "",
      "| Name | Value |",
      "| --- | --- |",
      "| <svg onload=alert(1)> | <iframe src=javascript:alert(1)> |",
    ].join("\n");
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.textContent).toContain("<script>");
    expect(container.textContent).toContain("onerror");
  });

  it("only links safe http(s) destinations", () => {
    const markdown = [
      "[safe](https://example.com/path)",
      "",
      "[js](javascript:alert(1))",
      "",
      "[data](data:text/html,<script>alert(1)</script>)",
      "",
      "[relative](/local)",
    ].join("\n");
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    const links = Array.from(container.querySelectorAll("a"));
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("https://example.com/path");
    expect(links[0]?.getAttribute("rel")).toBe("noreferrer noopener");
    expect(links[0]?.getAttribute("target")).toBe("_blank");
    expect(container.textContent).toContain("js");
    expect(container.textContent).toContain("relative");
  });

  it("decodes escaped table entities as text without creating markup", () => {
    const markdown = [
      "| Name | Value |",
      "| --- | --- |",
      "| A &amp; B | &lt;tag&gt; &#39;quoted&#39; |",
    ].join("\n");
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    expect(container.querySelector("table")?.textContent).toContain("A & B");
    expect(container.querySelector("table")?.textContent).toContain("<tag>");
    expect(container.querySelector("td")?.querySelector("tag")).toBeNull();
  });

  it("supports h6 headings and copying fenced code blocks", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const markdown = "###### Deep heading\n\n```css\n:root { color: #fff; }\n```";
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    expect(container.querySelector("h6")?.textContent).toBe("Deep heading");
    fireEvent.click(screen.getByRole("button", { name: "Copy code block" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(":root { color: #fff; }"));
  });

  it("renders nested lists and task list checkboxes", () => {
    const markdown = [
      "- Parent item",
      "  - Child item",
      "    1. Grandchild item",
      "- [x] Done task",
      "- [ ] Open task",
    ].join("\n");
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    expect(container.querySelector("ul > li ul > li")?.textContent).toContain("Child item");
    expect(container.querySelector("ul > li ul > li ol > li")?.textContent).toContain(
      "Grandchild item",
    );
    const boxes = container.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    expect(boxes).toHaveLength(2);
    expect(boxes[0]?.checked).toBe(true);
    expect(boxes[1]?.checked).toBe(false);
    expect(boxes[0]?.disabled).toBe(true);
  });

  it("preserves table alignment and keeps short atomic values on one line", () => {
    const markdown = [
      "| Status | Count | Notes |",
      "| :--- | ---: | :---: |",
      "| completed | 42 | A descriptive sentence that can wrap normally |",
      "| skipped | 3 | https://example.com/a/very/long/path/that/should/wrap/or/scroll |",
    ].join("\n");
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    const headers = Array.from(container.querySelectorAll("th"));
    expect(headers[0]?.style.textAlign).toBe("left");
    expect(headers[1]?.style.textAlign).toBe("right");
    expect(headers[2]?.style.textAlign).toBe("center");
    const firstRow = Array.from(container.querySelectorAll("tbody tr:first-child td"));
    expect(firstRow[0]?.className).toContain("markdown-document__cell--nowrap");
    expect(firstRow[1]?.className).toContain("markdown-document__cell--nowrap");
    expect(firstRow[2]?.className).not.toContain("markdown-document__cell--nowrap");
    expect(container.querySelector(".markdown-document__table-wrap")).not.toBeNull();
  });
});
