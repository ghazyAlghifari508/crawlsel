import { describe, expect, it } from "vitest";
import {
  getIndexedLine,
  HTML_LINE_STATE,
  indexHtmlSource,
  tokenizeIndexedLine,
} from "~/features/scrape/utils/html-source-lines";

function lineText(index: ReturnType<typeof indexHtmlSource>, lineNumber: number): string {
  return tokenizeIndexedLine(index, lineNumber)
    .map((token) => token.text)
    .join("");
}

describe("html-source-lines", () => {
  it("matches exact line counts across LF, CRLF, empty input, and trailing newlines", () => {
    expect(indexHtmlSource("").lineCount).toBe(1);
    expect(indexHtmlSource("a\n").lineCount).toBe(2);
    const crlf = "<div>\r\n  <p>hi</p>\r\n</div>";
    const index = indexHtmlSource(crlf);
    expect(index.lineCount).toBe(3);
    expect(getIndexedLine(index, 1)).toBe("<div>");
    expect(getIndexedLine(index, 2)).toBe("  <p>hi</p>");
    expect(getIndexedLine(index, 3)).toBe("</div>");
  });

  it("tracks parser states across multiline comments, tags, style, script, and raw text", () => {
    const html = [
      "<!DOCTYPE html>",
      "<!-- open comment",
      "still comment -->",
      "<div",
      '  class="box">',
      "<style>",
      "  .btn { color: #fff; }",
      "</style>",
      "<script>",
      '  const x = "<a href=x>";',
      "</script>",
      "<textarea>",
      "  <span>not a tag &amp;</span>",
      "</textarea>",
      "<![CDATA[",
      "  raw <tag>",
      "]]>",
      "<p>done</p>",
    ].join("\n");
    const index = indexHtmlSource(html);
    expect(index.lineCount).toBe(18);
    expect(index.lineStates[2]).toBe(HTML_LINE_STATE.COMMENT);
    expect(index.lineStates[4]).toBe(HTML_LINE_STATE.OPEN_TAG);
    expect(index.lineStates[6]).toBe(HTML_LINE_STATE.STYLE);
    expect(index.lineStates[9]).toBe(HTML_LINE_STATE.SCRIPT);
    expect(index.lineStates[12]).toBe(HTML_LINE_STATE.TEXTAREA);
    expect(index.lineStates[15]).toBe(HTML_LINE_STATE.CDATA);
    expect(index.lineStates[17]).toBe(HTML_LINE_STATE.HTML);

    for (let lineNumber = 1; lineNumber <= index.lineCount; lineNumber += 1) {
      expect(lineText(index, lineNumber)).toBe(getIndexedLine(index, lineNumber));
    }

    const cssTokens = tokenizeIndexedLine(index, 7);
    expect(cssTokens.some((token) => token.kind === "attr" && token.text === "color")).toBe(true);
    expect(cssTokens.some((token) => token.kind === "value" && token.text === "#fff")).toBe(true);

    const jsTokens = tokenizeIndexedLine(index, 10);
    expect(jsTokens.some((token) => token.kind === "attr" && token.text === "const")).toBe(true);
    expect(jsTokens.some((token) => token.kind === "tag")).toBe(false);

    const textareaTokens = tokenizeIndexedLine(index, 13);
    expect(textareaTokens.some((token) => token.kind === "tag")).toBe(false);
    expect(textareaTokens.some((token) => token.kind === "entity" && token.text === "&amp;")).toBe(
      true,
    );
  });

  it("exits style/script raw-text state on HTML5-valid closing tag variants", () => {
    const html = "<style>body{color:red}</style foo>\n<p>after</p>";
    const index = indexHtmlSource(html);
    expect(index.lineStates[1]).toBe(HTML_LINE_STATE.HTML);
    expect(tokenizeIndexedLine(index, 2).some((token) => token.kind === "tag")).toBe(true);
  });

  it("falls back to plain text on ultra-long single lines without losing content", () => {
    const longLine = `<div data-big="${"x".repeat(5_000)}"></div>`;
    const index = indexHtmlSource(longLine);
    expect(index.maxLineLength).toBe(longLine.length);
    const tokens = tokenizeIndexedLine(index, 1, { maxLineChars: 4_000 });
    expect(tokens).toEqual([{ text: longLine, kind: "text" }]);
  });
});
