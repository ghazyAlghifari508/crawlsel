import type { HtmlSourceToken } from "~/features/scrape/utils/html-source";
import {
  tokenizeCssLine,
  tokenizeScriptLine,
} from "~/features/scrape/utils/html-source-embed-tokens";

export const HTML_LINE_STATE = {
  HTML: 0,
  COMMENT: 1,
  STYLE: 2,
  SCRIPT: 3,
  TEXTAREA: 4,
  TITLE: 5,
  CDATA: 6,
  OPEN_TAG: 7,
} as const;

export type HtmlLineState = (typeof HTML_LINE_STATE)[keyof typeof HTML_LINE_STATE];

const RAW_TAG_NAME: Partial<Record<HtmlLineState, string>> = {
  [HTML_LINE_STATE.STYLE]: "style",
  [HTML_LINE_STATE.SCRIPT]: "script",
  [HTML_LINE_STATE.TEXTAREA]: "textarea",
  [HTML_LINE_STATE.TITLE]: "title",
};

const RAW_START_STATE: Record<string, HtmlLineState> = {
  style: HTML_LINE_STATE.STYLE,
  script: HTML_LINE_STATE.SCRIPT,
  textarea: HTML_LINE_STATE.TEXTAREA,
  title: HTML_LINE_STATE.TITLE,
};

export function toLineState(value: number | undefined): HtmlLineState {
  switch (value) {
    case HTML_LINE_STATE.COMMENT:
    case HTML_LINE_STATE.STYLE:
    case HTML_LINE_STATE.SCRIPT:
    case HTML_LINE_STATE.TEXTAREA:
    case HTML_LINE_STATE.TITLE:
    case HTML_LINE_STATE.CDATA:
    case HTML_LINE_STATE.OPEN_TAG:
      return value;
    default:
      return HTML_LINE_STATE.HTML;
  }
}

function isAsciiAlpha(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isTagNameChar(code: number): boolean {
  return (
    isAsciiAlpha(code) || (code >= 48 && code <= 57) || code === 45 || code === 58 || code === 95
  );
}

function push(tokens: HtmlSourceToken[], text: string, kind: HtmlSourceToken["kind"]): void {
  if (text.length === 0) return;
  const previous = tokens[tokens.length - 1];
  if (previous && previous.kind === kind) {
    previous.text += text;
    return;
  }
  tokens.push({ text, kind });
}

function findTagClose(source: string, start: number, limit: number): number {
  let quote = 0;
  for (let i = start; i < limit; i += 1) {
    const code = source.charCodeAt(i);
    if (quote !== 0) {
      if (code === quote) quote = 0;
      continue;
    }
    if (code === 34 || code === 39) quote = code;
    else if (code === 62) return i;
  }
  return -1;
}

/** Search only the current indexed line, even when the next tag is far away. */
function indexOfWithin(source: string, needle: string, start: number, end: number): number {
  for (let offset = start; offset <= end - needle.length; offset += 1) {
    if (source.startsWith(needle, offset)) return offset;
  }
  return -1;
}

function findRawClose(source: string, start: number, limit: number, state: HtmlLineState): number {
  const tagName = RAW_TAG_NAME[state];
  if (!tagName) return -1;
  const tagLen = tagName.length;
  let cursor = start;
  while (cursor + 2 + tagLen < limit) {
    const lt = indexOfWithin(source, "<", cursor, limit);
    if (lt === -1 || lt + 2 + tagLen >= limit) return -1;
    if (source.charCodeAt(lt + 1) === 47) {
      const candidate = source.slice(lt + 2, lt + 2 + tagLen).toLowerCase();
      if (candidate === tagName) {
        const next = source.charCodeAt(lt + 2 + tagLen);
        if (
          next === 32 ||
          next === 9 ||
          next === 10 ||
          next === 12 ||
          next === 13 ||
          next === 47 ||
          next === 62
        ) {
          return lt;
        }
      }
    }
    cursor = lt + 1;
  }
  return -1;
}

function isSelfClosingRange(source: string, start: number, close: number): number {
  let i = close - 1;
  while (i >= start) {
    const code = source.charCodeAt(i);
    if (code === 32 || code === 9 || code === 13 || code === 12) {
      i -= 1;
      continue;
    }
    return code === 47 ? i : -1;
  }
  return -1;
}

function tokenizeTagBody(body: string, tokens: HtmlSourceToken[]): void {
  const attrPattern = /(\s+)|([^\s=/>]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)?|[^\s]+/g;
  for (const match of body.matchAll(attrPattern)) {
    if (match[1]) push(tokens, match[1], "text");
    else if (match[2]) {
      push(tokens, match[2], "attr");
      if (match[3]) push(tokens, match[3], "tag");
      if (match[4]) push(tokens, match[4], "value");
    } else if (match[0]) {
      push(tokens, match[0], "tag");
    }
  }
}

function rawStateForOpenTag(name: string, selfClosing: boolean): HtmlLineState | null {
  if (selfClosing) return null;
  return RAW_START_STATE[name.toLowerCase()] ?? null;
}

function tokenizeTextEntities(text: string, tokens: HtmlSourceToken[]): void {
  const entity = /&(?:[A-Za-z][A-Za-z0-9]+|#\d+|#x[0-9a-fA-F]+);/g;
  let cursor = 0;
  for (const match of text.matchAll(entity)) {
    const index = match.index ?? 0;
    if (index > cursor) push(tokens, text.slice(cursor, index), "text");
    push(tokens, match[0], "entity");
    cursor = index + match[0].length;
  }
  if (cursor < text.length) push(tokens, text.slice(cursor), "text");
}

function tokenizeRawSegment(
  segment: string,
  state: HtmlLineState,
  tokens: HtmlSourceToken[],
): void {
  if (segment.length === 0) return;
  if (state === HTML_LINE_STATE.STYLE) {
    for (const token of tokenizeCssLine(segment)) push(tokens, token.text, token.kind);
  } else if (state === HTML_LINE_STATE.SCRIPT) {
    for (const token of tokenizeScriptLine(segment)) push(tokens, token.text, token.kind);
  } else {
    tokenizeTextEntities(segment, tokens);
  }
}

function matchesAt(source: string, index: number, limit: number, needle: string): boolean {
  if (index + needle.length > limit) return false;
  for (let i = 0; i < needle.length; i += 1) {
    if (source.charCodeAt(index + i) !== needle.charCodeAt(i)) return false;
  }
  return true;
}

function matchesDoctype(source: string, index: number, limit: number): boolean {
  if (index + 9 > limit) return false;
  const word = source.slice(index, index + 9).toLowerCase();
  if (word !== "<!doctype") return false;
  if (index + 9 === limit) return true;
  const next = source.charCodeAt(index + 9);
  return next === 32 || next === 9 || next === 62 || next === 12;
}

/**
 * Scans one source line range `[rangeStart, rangeEnd)` from its parser entry
 * state, optionally emitting syntax tokens without copying the full document.
 */
export function scanHtmlRange(
  source: string,
  rangeStart: number,
  rangeEnd: number,
  initialState: HtmlLineState,
  emit: boolean,
): { state: HtmlLineState; tokens: HtmlSourceToken[] } {
  const tokens: HtmlSourceToken[] = [];
  let state: HtmlLineState = initialState;
  let cursor = rangeStart;

  while (cursor < rangeEnd) {
    if (state === HTML_LINE_STATE.COMMENT) {
      const end = indexOfWithin(source, "-->", cursor, rangeEnd);
      if (end === -1 || end >= rangeEnd) {
        if (emit) push(tokens, source.slice(cursor, rangeEnd), "comment");
        return { state, tokens };
      }
      if (emit) push(tokens, source.slice(cursor, end + 3), "comment");
      cursor = end + 3;
      state = HTML_LINE_STATE.HTML;
      continue;
    }

    if (state === HTML_LINE_STATE.CDATA) {
      const end = indexOfWithin(source, "]]>", cursor, rangeEnd);
      if (end === -1 || end >= rangeEnd) {
        if (emit) push(tokens, source.slice(cursor, rangeEnd), "doctype");
        return { state, tokens };
      }
      if (emit) push(tokens, source.slice(cursor, end + 3), "doctype");
      cursor = end + 3;
      state = HTML_LINE_STATE.HTML;
      continue;
    }

    if (state === HTML_LINE_STATE.OPEN_TAG) {
      const close = findTagClose(source, cursor, rangeEnd);
      if (close === -1) {
        if (emit) tokenizeTagBody(source.slice(cursor, rangeEnd), tokens);
        return { state, tokens };
      }
      const slashIndex = isSelfClosingRange(source, cursor, close);
      if (emit) {
        const bodyEnd = slashIndex === -1 ? close : slashIndex;
        tokenizeTagBody(source.slice(cursor, bodyEnd), tokens);
        push(tokens, slashIndex === -1 ? ">" : `${source.slice(slashIndex, close)}>`, "tag");
      }
      cursor = close + 1;
      state = HTML_LINE_STATE.HTML;
      continue;
    }

    if (RAW_TAG_NAME[state]) {
      const closeStart = findRawClose(source, cursor, rangeEnd, state);
      if (closeStart === -1) {
        if (emit) tokenizeRawSegment(source.slice(cursor, rangeEnd), state, tokens);
        return { state, tokens };
      }
      if (emit) tokenizeRawSegment(source.slice(cursor, closeStart), state, tokens);
      cursor = closeStart;
      state = HTML_LINE_STATE.HTML;
      continue;
    }

    const lt = indexOfWithin(source, "<", cursor, rangeEnd);
    if (lt === -1 || lt >= rangeEnd) {
      if (emit) tokenizeTextEntities(source.slice(cursor, rangeEnd), tokens);
      return { state, tokens };
    }
    if (lt > cursor && emit) tokenizeTextEntities(source.slice(cursor, lt), tokens);
    cursor = lt;

    if (matchesAt(source, cursor, rangeEnd, "<!--")) {
      const end = indexOfWithin(source, "-->", cursor + 4, rangeEnd);
      if (end === -1 || end >= rangeEnd) {
        if (emit) push(tokens, source.slice(cursor, rangeEnd), "comment");
        return { state: HTML_LINE_STATE.COMMENT, tokens };
      }
      if (emit) push(tokens, source.slice(cursor, end + 3), "comment");
      cursor = end + 3;
      continue;
    }

    if (matchesAt(source, cursor, rangeEnd, "<![CDATA[")) {
      const end = indexOfWithin(source, "]]>", cursor + 9, rangeEnd);
      if (end === -1 || end >= rangeEnd) {
        if (emit) push(tokens, source.slice(cursor, rangeEnd), "doctype");
        return { state: HTML_LINE_STATE.CDATA, tokens };
      }
      if (emit) push(tokens, source.slice(cursor, end + 3), "doctype");
      cursor = end + 3;
      continue;
    }

    if (matchesDoctype(source, cursor, rangeEnd)) {
      const close = findTagClose(source, cursor + 2, rangeEnd);
      if (close === -1) {
        if (emit) push(tokens, source.slice(cursor, rangeEnd), "doctype");
        return { state, tokens };
      }
      if (emit) push(tokens, source.slice(cursor, close + 1), "doctype");
      cursor = close + 1;
      continue;
    }

    const isClosing = cursor + 1 < rangeEnd && source.charCodeAt(cursor + 1) === 47;
    const nameStart = isClosing ? cursor + 2 : cursor + 1;
    if (nameStart >= rangeEnd || !isAsciiAlpha(source.charCodeAt(nameStart))) {
      if (emit) push(tokens, "<", "text");
      cursor += 1;
      continue;
    }

    let nameEnd = nameStart + 1;
    while (nameEnd < rangeEnd && isTagNameChar(source.charCodeAt(nameEnd))) {
      nameEnd += 1;
    }
    const name = source.slice(nameStart, nameEnd);
    const close = findTagClose(source, nameEnd, rangeEnd);
    if (close === -1) {
      if (emit) {
        push(tokens, `${isClosing ? "</" : "<"}${name}`, "tag");
        tokenizeTagBody(source.slice(nameEnd, rangeEnd), tokens);
      }
      return { state: HTML_LINE_STATE.OPEN_TAG, tokens };
    }

    const slashIndex = isSelfClosingRange(source, nameEnd, close);
    if (emit) {
      const bodyEnd = slashIndex === -1 ? close : slashIndex;
      push(tokens, `${isClosing ? "</" : "<"}${name}`, "tag");
      tokenizeTagBody(source.slice(nameEnd, bodyEnd), tokens);
      push(tokens, slashIndex === -1 ? ">" : `${source.slice(slashIndex, close)}>`, "tag");
    }
    cursor = close + 1;
    if (!isClosing) {
      const nextRaw = rawStateForOpenTag(name, slashIndex !== -1);
      if (nextRaw !== null) state = nextRaw;
    }
  }

  return { state, tokens };
}
