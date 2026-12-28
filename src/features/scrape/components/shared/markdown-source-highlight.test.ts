import { describe, expect, it } from "vitest";
import { buildMarkdownSourceView } from "./markdown-source-highlight";

describe("buildMarkdownSourceView", () => {
  it("tokenizes headings, fences, tables, links, inline code, and bold", () => {
    const markdown = [
      "# Title",
      "",
      "> Quote",
      "",
      "- **Item** with `code` and [link](https://example.com)",
      "",
      "| Col | Val |",
      "| --- | --- |",
      "| A | `#fff` |",
      "",
      "```css",
      ".x { color: #fff; }",
      "```",
    ].join("\n");
    const view = buildMarkdownSourceView(markdown);
    expect(view.totalLines).toBe(13);
    expect(view.truncatedLines).toBe(false);
    expect(view.truncatedChars).toBe(false);
    expect(view.rows[0]?.tokens.map((t) => t.kind)).toEqual(["marker", "heading"]);
    expect(view.rows[2]?.tokens[0]?.kind).toBe("quote");
    expect(view.rows[4]?.tokens.some((t) => t.kind === "strong")).toBe(true);
    expect(view.rows[4]?.tokens.some((t) => t.kind === "code")).toBe(true);
    expect(view.rows[4]?.tokens.some((t) => t.kind === "url")).toBe(true);
    expect(view.rows[7]?.tokens[0]?.kind).toBe("rule");
    expect(view.rows[10]?.tokens[0]?.kind).toBe("fence");
    expect(view.rows[11]?.tokens[0]?.kind).toBe("code");
  });

  it("bounds lines and characters without losing total counts", () => {
    const markdown = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join("\n");
    const byLines = buildMarkdownSourceView(markdown, { maxLines: 4 });
    expect(byLines.truncatedLines).toBe(true);
    expect(byLines.totalLines).toBe(10);
    expect(byLines.shownLines).toBe(4);

    const byChars = buildMarkdownSourceView(markdown, { maxChars: 15 });
    expect(byChars.truncatedChars).toBe(true);
    expect(byChars.shownLines).toBeLessThan(10);
  });
});
