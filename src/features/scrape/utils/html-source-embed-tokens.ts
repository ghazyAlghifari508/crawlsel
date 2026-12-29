import type { HtmlSourceToken } from "~/features/scrape/utils/html-source";

const JS_KEYWORDS = new Set([
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "from",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "let",
  "new",
  "null",
  "of",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "undefined",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);

const CSS_LINE_TOKEN =
  /(\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@[A-Za-z-]+)|([A-Za-z-]+(?=\s*:))|(-?\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|vmin|vmax|s|ms|deg|fr)?\b|#[0-9a-fA-F]{3,8}\b)/g;

const JS_LINE_TOKEN =
  /(\/\/.*$)|(\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b[A-Za-z_$][\w$]*\b)|(\b\d+(?:\.\d+)?\b)/g;

function pushToken(tokens: HtmlSourceToken[], text: string, kind: HtmlSourceToken["kind"]): void {
  if (text.length === 0) return;
  const previous = tokens[tokens.length - 1];
  if (previous && previous.kind === kind) {
    previous.text += text;
    return;
  }
  tokens.push({ text, kind });
}

/**
 * Highlights a single CSS line inside a `<style>` element using the existing
 * restrained palette (`tag` for at-rules, `attr` for properties, `value` for
 * strings/units/hex colors, `comment` for block comments).
 */
export function tokenizeCssLine(line: string): HtmlSourceToken[] {
  const tokens: HtmlSourceToken[] = [];
  let cursor = 0;
  for (const match of line.matchAll(CSS_LINE_TOKEN)) {
    const index = match.index ?? 0;
    if (index > cursor) pushToken(tokens, line.slice(cursor, index), "text");
    const raw = match[0];
    if (match[1]) pushToken(tokens, raw, "comment");
    else if (match[2] || match[5]) pushToken(tokens, raw, "value");
    else if (match[3]) pushToken(tokens, raw, "tag");
    else if (match[4]) pushToken(tokens, raw, "attr");
    else pushToken(tokens, raw, "text");
    cursor = index + raw.length;
  }
  if (cursor < line.length) pushToken(tokens, line.slice(cursor), "text");
  return tokens;
}

/**
 * Highlights a single JS/JSON line inside a `<script>` element using the
 * existing restrained palette (`attr` for keywords, `value` for strings,
 * `doctype` for numeric literals, `comment` for line/block comments).
 */
export function tokenizeScriptLine(line: string): HtmlSourceToken[] {
  const tokens: HtmlSourceToken[] = [];
  let cursor = 0;
  for (const match of line.matchAll(JS_LINE_TOKEN)) {
    const index = match.index ?? 0;
    if (index > cursor) pushToken(tokens, line.slice(cursor, index), "text");
    const raw = match[0];
    if (match[1] || match[2]) pushToken(tokens, raw, "comment");
    else if (match[3]) pushToken(tokens, raw, "value");
    else if (match[4]) pushToken(tokens, raw, JS_KEYWORDS.has(raw) ? "attr" : "text");
    else if (match[5]) pushToken(tokens, raw, "doctype");
    else pushToken(tokens, raw, "text");
    cursor = index + raw.length;
  }
  if (cursor < line.length) pushToken(tokens, line.slice(cursor), "text");
  return tokens;
}
