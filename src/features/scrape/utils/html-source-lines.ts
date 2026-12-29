import { SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS } from "~/features/scrape/types/limits";
import type { HtmlSourceToken } from "~/features/scrape/utils/html-source";
import {
  HTML_LINE_STATE,
  type HtmlLineState,
  scanHtmlRange,
  toLineState,
} from "~/features/scrape/utils/html-source-scan";

export { HTML_LINE_STATE };

const utf8Encoder = new TextEncoder();

export interface HtmlSourceIndex {
  content: string;
  starts: Int32Array;
  ends: Int32Array;
  lineStates: Uint8Array;
  lineCount: number;
  maxLineLength: number;
  totalBytes: number;
}

/**
 * Indexes source line offsets and per-line parser entry states in one linear,
 * zero-copy pass without duplicating lines into an array of substrings.
 */
export function indexHtmlSource(content: string): HtmlSourceIndex {
  const len = content.length;
  let lineCount = 1;
  for (let i = 0; i < len; i += 1) {
    if (content.charCodeAt(i) === 10) lineCount += 1;
  }

  const starts = new Int32Array(lineCount);
  const ends = new Int32Array(lineCount);
  const lineStates = new Uint8Array(lineCount);
  let maxLineLength = 0;
  let row = 0;
  let lineStart = 0;
  let state: HtmlLineState = HTML_LINE_STATE.HTML;

  for (let i = 0; i <= len; i += 1) {
    if (i !== len && content.charCodeAt(i) !== 10) continue;
    const lineEnd = i > lineStart && content.charCodeAt(i - 1) === 13 ? i - 1 : i;
    starts[row] = lineStart;
    ends[row] = lineEnd;
    lineStates[row] = state;
    const lineLen = lineEnd - lineStart;
    if (lineLen > maxLineLength) maxLineLength = lineLen;
    if (i < len) {
      state = scanHtmlRange(content, lineStart, lineEnd, state, false).state;
    }
    row += 1;
    lineStart = i + 1;
  }

  return {
    content,
    starts,
    ends,
    lineStates,
    lineCount,
    maxLineLength,
    totalBytes: utf8Encoder.encode(content).byteLength,
  };
}

export function getIndexedLine(index: HtmlSourceIndex, lineNumber: number): string {
  const row = lineNumber - 1;
  if (row < 0 || row >= index.lineCount) return "";
  return index.content.slice(index.starts[row] ?? 0, index.ends[row] ?? 0);
}

/**
 * Highlights one indexed line using its precomputed parser entry state. Lines
 * longer than `SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS` fall back to plain text
 * so huge minified attributes or lines never spawn thousands of token spans.
 */
export function tokenizeIndexedLine(
  index: HtmlSourceIndex,
  lineNumber: number,
  options: { maxLineChars?: number } = {},
): HtmlSourceToken[] {
  const row = lineNumber - 1;
  if (row < 0 || row >= index.lineCount) return [];
  const start = index.starts[row] ?? 0;
  const end = index.ends[row] ?? 0;
  const length = end - start;
  if (length === 0) return [];
  const maxLineChars = options.maxLineChars ?? SCRAPE_HTML_HIGHLIGHT_MAX_LINE_CHARS;
  if (length > maxLineChars) {
    return [{ text: index.content.slice(start, end), kind: "text" }];
  }
  const entry = toLineState(index.lineStates[row]);
  try {
    return scanHtmlRange(index.content, start, end, entry, true).tokens;
  } catch {
    return [{ text: index.content.slice(start, end), kind: "text" }];
  }
}
