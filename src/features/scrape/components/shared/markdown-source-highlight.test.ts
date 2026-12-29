import { describe, expect, it } from "vitest";
import { buildMarkdownSourceView, buildPlainMarkdownSourceView } from "./markdown-source-highlight";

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
    expect(view.rows[0]?.tokens.map((t) => t.kind)).toEqual(["marker", "heading"]);
    expect(view.rows[2]?.tokens[0]?.kind).toBe("quote");
    expect(view.rows[4]?.tokens.some((t) => t.kind === "strong")).toBe(true);
    expect(view.rows[4]?.tokens.some((t) => t.kind === "code")).toBe(true);
    expect(view.rows[4]?.tokens.some((t) => t.kind === "url")).toBe(true);
    expect(view.rows[7]?.tokens[0]?.kind).toBe("rule");
    expect(view.rows[10]?.tokens[0]?.kind).toBe("fence");
    expect(view.rows[11]?.tokens[0]?.kind).toBe("code");
  });

  it("keeps every line of a multi-thousand-line document without truncation", () => {
    const lines = Array.from({ length: 4_050 }, (_, index) =>
      index % 7 === 0 ? "" : `Line ${index + 1}: \`value_${index + 1}\` — ünïcode`,
    );
    const markdown = lines.join("\n");
    const view = buildMarkdownSourceView(markdown);
    expect(view.totalLines).toBe(4_050);
    expect(view.rows).toHaveLength(4_050);
    expect(view.rows[0]?.lineNumber).toBe(1);
    expect(view.rows.at(-1)?.lineNumber).toBe(4_050);
    expect(
      view.rows
        .at(-1)
        ?.tokens.map((token) => token.text)
        .join(""),
    ).toContain("Line 4050");
    const blankLine = view.rows[7];
    expect(blankLine?.tokens).toEqual([]);
  });

  it("handles CRLF, LF, trailing newlines, indentation, tabs and long lines", () => {
    const longLine = `https://example.com/${"segment/".repeat(400)}`;
    const markdown = `# Title\r\n\r\n\tindented\tline\r\n${longLine}\n`;
    const view = buildMarkdownSourceView(markdown);
    expect(view.totalLines).toBe(5);
    expect(view.rows[2]?.tokens.map((token) => token.text).join("")).toBe("\tindented\tline");
    expect(view.rows[3]?.tokens.map((token) => token.text).join("")).toBe(longLine);
    expect(view.rows[4]?.tokens).toEqual([]);
  });

  it("provides a complete plain-text fallback view", () => {
    const markdown = "# Title\n\nBody `code`\n";
    const view = buildPlainMarkdownSourceView(markdown);
    expect(view.totalLines).toBe(4);
    expect(view.rows.every((row) => row.tokens.every((token) => token.kind === "text"))).toBe(true);
    expect(view.rows[2]?.tokens[0]?.text).toBe("Body `code`");
  });
});
