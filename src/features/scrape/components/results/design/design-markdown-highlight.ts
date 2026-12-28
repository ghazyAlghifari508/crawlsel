import {
  SCRAPE_SOURCE_PREVIEW_MAX_CHARS,
  SCRAPE_SOURCE_PREVIEW_MAX_LINES,
} from "~/features/scrape/types/limits";

export type MarkdownSourceTokenKind =
  | "text"
  | "heading"
  | "marker"
  | "code"
  | "fence"
  | "strong"
  | "link"
  | "url"
  | "quote"
  | "rule"
  | "table";

export interface MarkdownSourceToken {
  text: string;
  kind: MarkdownSourceTokenKind;
}

interface MarkdownSourceRow {
  lineNumber: number;
  tokens: MarkdownSourceToken[];
}

export interface MarkdownSourceView {
  rows: MarkdownSourceRow[];
  totalLines: number;
  shownLines: number;
  totalBytes: number;
  truncatedLines: boolean;
  truncatedChars: boolean;
}

export const MARKDOWN_SOURCE_TOKEN_CLASS: Record<MarkdownSourceTokenKind, string | null> = {
  text: null,
  heading: "md-source__token--heading",
  marker: "md-source__token--marker",
  code: "md-source__token--code",
  fence: "md-source__token--fence",
  strong: "md-source__token--strong",
  link: "md-source__token--link",
  url: "md-source__token--url",
  quote: "md-source__token--quote",
  rule: "md-source__token--rule",
  table: "md-source__token--table",
};

const INLINE_PATTERN = /`[^`]*`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)/g;

function tokenizeInline(text: string): MarkdownSourceToken[] {
  const tokens: MarkdownSourceToken[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      tokens.push({ text: text.slice(cursor, index), kind: "text" });
    }
    const raw = match[0];
    if (raw.startsWith("`")) {
      tokens.push({ text: raw, kind: "code" });
    } else if (raw.startsWith("**")) {
      tokens.push({ text: raw, kind: "strong" });
    } else {
      const split = raw.indexOf("](");
      if (split !== -1) {
        tokens.push({ text: raw.slice(0, split + 1), kind: "link" });
        tokens.push({ text: "(", kind: "marker" });
        tokens.push({ text: raw.slice(split + 2, -1), kind: "url" });
        tokens.push({ text: ")", kind: "marker" });
      } else {
        tokens.push({ text: raw, kind: "text" });
      }
    }
    cursor = index + raw.length;
  }
  if (cursor < text.length) {
    tokens.push({ text: text.slice(cursor), kind: "text" });
  }
  return tokens;
}

function tokenizeTableLine(line: string): MarkdownSourceToken[] {
  if (/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line)) {
    return [{ text: line, kind: "rule" }];
  }
  const tokens: MarkdownSourceToken[] = [];
  const parts = line.split("|");
  for (let index = 0; index < parts.length; index += 1) {
    const segment = parts[index] ?? "";
    if (segment.length > 0) {
      tokens.push(...tokenizeInline(segment));
    }
    if (index < parts.length - 1) {
      tokens.push({ text: "|", kind: "table" });
    }
  }
  return tokens;
}

function tokenizeLine(
  line: string,
  inFence: boolean,
): { tokens: MarkdownSourceToken[]; nextFence: boolean } {
  if (/^\s*```/.test(line)) {
    return { tokens: [{ text: line, kind: "fence" }], nextFence: !inFence };
  }
  if (inFence) {
    return { tokens: [{ text: line, kind: "code" }], nextFence: true };
  }
  const heading = /^(\s*#{1,6}\s+)(.*)$/.exec(line);
  if (heading) {
    return {
      tokens: [
        { text: heading[1] ?? "", kind: "marker" },
        { text: heading[2] ?? "", kind: "heading" },
      ],
      nextFence: false,
    };
  }
  if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) {
    return { tokens: [{ text: line, kind: "rule" }], nextFence: false };
  }
  const quote = /^(\s*>\s?)(.*)$/.exec(line);
  if (quote) {
    return {
      tokens: [{ text: quote[1] ?? "", kind: "quote" }, ...tokenizeInline(quote[2] ?? "")],
      nextFence: false,
    };
  }
  if (line.trimStart().startsWith("|")) {
    return { tokens: tokenizeTableLine(line), nextFence: false };
  }
  const list = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/.exec(line);
  if (list) {
    return {
      tokens: [{ text: list[1] ?? "", kind: "marker" }, ...tokenizeInline(list[2] ?? "")],
      nextFence: false,
    };
  }
  return { tokens: tokenizeInline(line), nextFence: false };
}

export interface BuildMarkdownSourceViewOptions {
  maxLines?: number;
  maxChars?: number;
}

/**
 * Lightweight, zero-dependency Markdown source tokenizer for the read-only
 * source tab. Bounds DOM rows on unusually large artifacts while Copy and
 * Download always operate on the complete stored document.
 */
export function buildMarkdownSourceView(
  content: string,
  options: BuildMarkdownSourceViewOptions = {},
): MarkdownSourceView {
  const maxLines = options.maxLines ?? SCRAPE_SOURCE_PREVIEW_MAX_LINES;
  const maxChars = options.maxChars ?? SCRAPE_SOURCE_PREVIEW_MAX_CHARS;
  const rawLines = content.split(/\r?\n/);
  const totalLines = rawLines.length;
  const truncatedLines = totalLines > maxLines;
  let visibleLines = rawLines.slice(0, maxLines);
  let truncatedChars = false;
  let charCount = 0;
  const bounded: string[] = [];
  for (const line of visibleLines) {
    const cost = bounded.length === 0 ? line.length : line.length + 1;
    if (charCount + cost > maxChars) {
      const remaining = Math.max(0, maxChars - charCount - (bounded.length === 0 ? 0 : 1));
      if (remaining > 0) bounded.push(line.slice(0, remaining));
      truncatedChars = true;
      break;
    }
    bounded.push(line);
    charCount += cost;
  }
  visibleLines = bounded;

  const rows: MarkdownSourceRow[] = [];
  let inFence = false;
  for (let index = 0; index < visibleLines.length; index += 1) {
    const line = visibleLines[index] ?? "";
    const result = tokenizeLine(line, inFence);
    inFence = result.nextFence;
    rows.push({ lineNumber: index + 1, tokens: result.tokens });
  }
  return {
    rows,
    totalLines,
    shownLines: rows.length,
    totalBytes: new TextEncoder().encode(content).byteLength,
    truncatedLines,
    truncatedChars,
  };
}
