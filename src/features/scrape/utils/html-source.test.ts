import { describe, expect, it } from "vitest";
import { buildHtmlSourceView } from "~/features/scrape/utils/html-source";

describe("bounded HTML source view", () => {
  it("builds line-numbered highlighted rows and reports size metadata", () => {
    const html = `<!DOCTYPE html>\n<html>\n  <body class="page">Hi &amp; welcome</body>\n</html>`;
    const view = buildHtmlSourceView(html);
    expect(view.totalLines).toBe(4);
    expect(view.shownLines).toBe(4);
    expect(view.truncatedLines).toBe(false);
    expect(view.truncatedChars).toBe(false);
    expect(view.totalBytes).toBe(new TextEncoder().encode(html).byteLength);
    expect(view.rows.map((row) => row.lineNumber)).toEqual([1, 2, 3, 4]);
    const allTokens = view.rows.flatMap((row) => row.tokens);
    expect(allTokens.some((token) => token.kind === "doctype")).toBe(true);
    expect(allTokens.some((token) => token.kind === "tag")).toBe(true);
    expect(allTokens.some((token) => token.kind === "attr")).toBe(true);
    expect(allTokens.some((token) => token.kind === "value")).toBe(true);
    expect(allTokens.some((token) => token.kind === "entity")).toBe(true);
    expect(view.rows.map((row) => row.tokens.map((token) => token.text).join("")).join("\n")).toBe(
      html,
    );
  });

  it("bounds lines and characters while preserving complete content upstream", () => {
    const content = Array.from({ length: 10 }, (_, index) => `<p>line ${index}</p>`).join("\n");
    const byLines = buildHtmlSourceView(content, { maxLines: 3 });
    expect(byLines.totalLines).toBe(10);
    expect(byLines.shownLines).toBe(3);
    expect(byLines.truncatedLines).toBe(true);
    expect(byLines.truncatedChars).toBe(false);
    expect(byLines.rows.map((row) => row.lineNumber)).toEqual([1, 2, 3]);

    const byChars = buildHtmlSourceView(content, { maxLines: 100, maxChars: 25 });
    expect(byChars.truncatedChars).toBe(true);
    const rendered = byChars.rows.flatMap((row) => row.tokens.map((token) => token.text)).join("");
    expect(rendered.length).toBeLessThanOrEqual(25);
    expect(content).toContain("line 9");
  });

  it("handles empty content, trailing newlines and multi-line tokens", () => {
    const empty = buildHtmlSourceView("");
    expect(empty.rows).toHaveLength(1);
    expect(empty.rows[0]?.tokens).toEqual([]);
    const trailing = buildHtmlSourceView("a\n");
    expect(trailing.rows.map((row) => row.tokens.map((token) => token.text).join(""))).toEqual([
      "a",
      "",
    ]);
    const multilineComment = buildHtmlSourceView("<!-- one\ntwo -->\n<p>x</p>");
    expect(multilineComment.totalLines).toBe(3);
    expect(
      multilineComment.rows.map((row) => row.tokens.map((token) => token.text).join("")),
    ).toEqual(["<!-- one", "two -->", "<p>x</p>"]);
    expect(multilineComment.rows[0]?.tokens.some((token) => token.kind === "comment")).toBe(true);
  });
});
