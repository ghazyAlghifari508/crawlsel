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
    expect(container.querySelector("h2")?.textContent).toBe("Acme - Style Reference");
    expect(container.querySelector("h3")?.textContent).toBe("Foundations / Shared Tokens");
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
    const markdown = "##### Deep heading\n\n```css\n:root { color: #fff; }\n```";
    const { container } = render(<MarkdownDocumentView markdown={markdown} />);
    expect(container.querySelector("h6")?.textContent).toBe("Deep heading");
    fireEvent.click(screen.getByRole("button", { name: "Copy code block" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(":root { color: #fff; }"));
  });
});
