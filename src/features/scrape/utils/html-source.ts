import {
  SCRAPE_SOURCE_PREVIEW_MAX_CHARS,
  SCRAPE_SOURCE_PREVIEW_MAX_LINES,
} from "~/features/scrape/types/limits";

export type HtmlSourceTokenKind =
  "text" | "tag" | "attr" | "value" | "comment" | "doctype" | "entity";

export interface HtmlSourceToken {
  text: string;
  kind: HtmlSourceTokenKind;
}

export interface HtmlSourceRow {
  lineNumber: number;
  tokens: HtmlSourceToken[];
}

export interface HtmlSourceView {
  rows: HtmlSourceRow[];
  totalLines: number;
  shownLines: number;
  totalBytes: number;
  truncatedLines: boolean;
  truncatedChars: boolean;
}

export const HTML_SOURCE_TOKEN_CLASS: Record<HtmlSourceTokenKind, string | null> = {
  text: null,
  tag: "html-source__token--tag",
  attr: "html-source__token--attr",
  value: "html-source__token--value",
  comment: "html-source__token--comment",
  doctype: "html-source__token--doctype",
  entity: "html-source__token--entity",
};

const HTML_TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/?[A-Za-z][^>]*>|&(?:[A-Za-z][A-Za-z0-9]+|#\d+|#x[0-9a-fA-F]+);/gi;

function tokenizeTag(tag: string): HtmlSourceToken[] {
  const match = /^(<\/?)([A-Za-z][\w:-]*)([\s\S]*?)(\/?>)$/.exec(tag);
  if (!match) return [{ text: tag, kind: "tag" }];
  const tokens: HtmlSourceToken[] = [{ text: `${match[1] ?? ""}${match[2] ?? ""}`, kind: "tag" }];
  const rest = match[3] ?? "";
  const attrPattern = /(\s+)|([^\s=/>]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)?|[^\s]+/g;
  for (const attrMatch of rest.matchAll(attrPattern)) {
    if (attrMatch[1]) {
      tokens.push({ text: attrMatch[1], kind: "text" });
    } else if (attrMatch[2]) {
      tokens.push({ text: attrMatch[2], kind: "attr" });
      if (attrMatch[3]) tokens.push({ text: attrMatch[3], kind: "tag" });
      if (attrMatch[4]) tokens.push({ text: attrMatch[4], kind: "value" });
    } else if (attrMatch[0]) {
      tokens.push({ text: attrMatch[0], kind: "tag" });
    }
  }
  tokens.push({ text: match[4] ?? ">", kind: "tag" });
  return tokens;
}

function tokenizeHtml(text: string): HtmlSourceToken[] {
  const tokens: HtmlSourceToken[] = [];
  let cursor = 0;
  for (const match of text.matchAll(HTML_TOKEN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      tokens.push({ text: text.slice(cursor, index), kind: "text" });
    }
    const raw = match[0];
    if (/^<\//.test(raw) || /^<[A-Za-z]/.test(raw)) {
      tokens.push(...tokenizeTag(raw));
    } else if (/^<!--/.test(raw)) {
      tokens.push({ text: raw, kind: "comment" });
    } else if (/^<!/.test(raw)) {
      tokens.push({ text: raw, kind: "doctype" });
    } else {
      tokens.push({ text: raw, kind: "entity" });
    }
    cursor = index + raw.length;
  }
  if (cursor < text.length) {
    tokens.push({ text: text.slice(cursor), kind: "text" });
  }
  return tokens;
}

export interface BuildHtmlSourceViewOptions {
  maxLines?: number;
  maxChars?: number;
}

/**
 * Bounded source presentation for large HTML documents. The preview clips both
 * line count and rendered characters to keep the DOM responsive; copying and
 * downloading always operate on the complete artifact, never this view.
 */
export function buildHtmlSourceView(
  content: string,
  options: BuildHtmlSourceViewOptions = {},
): HtmlSourceView {
  const maxLines = options.maxLines ?? SCRAPE_SOURCE_PREVIEW_MAX_LINES;
  const maxChars = options.maxChars ?? SCRAPE_SOURCE_PREVIEW_MAX_CHARS;
  const lines = content.split(/\r?\n/);
  const totalLines = lines.length;
  const truncatedLines = totalLines > maxLines;
  let visible = lines.slice(0, maxLines).join("\n");
  let truncatedChars = false;
  if (visible.length > maxChars) {
    visible = visible.slice(0, maxChars);
    truncatedChars = true;
  }
  const tokens = tokenizeHtml(visible);
  const rows: HtmlSourceRow[] = [];
  let current: HtmlSourceToken[] = [];
  let lineNumber = 1;
  const emit = (token: HtmlSourceToken) => {
    const parts = token.text.split("\n");
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index] ?? "";
      if (part.length > 0) current.push({ text: part, kind: token.kind });
      if (index < parts.length - 1) {
        rows.push({ lineNumber, tokens: current });
        current = [];
        lineNumber += 1;
      }
    }
  };
  for (const token of tokens) emit(token);
  rows.push({ lineNumber, tokens: current });
  return {
    rows,
    totalLines,
    shownLines: rows.length,
    totalBytes: new TextEncoder().encode(content).byteLength,
    truncatedLines,
    truncatedChars,
  };
}
