import { tokenize, tokenTypes } from "css-tree/tokenizer";
import { ident, string, url } from "css-tree/utils";

/**
 * Token-level CSS rewriting. Only the matched references are replaced; every
 * other byte of the stylesheet is preserved, so cascade, hacks and unknown
 * syntax survive untouched.
 */
export interface CssRewriteHandlers {
  /** Full replacement text for a `url()` or `image-set()` string reference. */
  url: (value: string) => string;
  /** Replacement for a whole `@import` statement; `condition` is its layer/supports/media text. */
  importRule?: (value: string, condition: string) => string;
  /** Replacement for a `(prefers-color-scheme: …)` media feature. */
  colorScheme?: (scheme: "light" | "dark") => string;
  /** Treat custom elements as upgraded (`:defined` matches), since no script runs. */
  definedSelector?: boolean;
}

/** Serializes a CSS `url()` with a quoted, escaped string. */
export function cssUrl(value: string): string {
  return `url(${string.encode(value)})`;
}

/**
 * Absolute http(s) URL of a CSS or attribute reference; null for inline data,
 * fragments and other schemes, which must be kept as written.
 */
export function resolveResourceUrl(value: string, base: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  try {
    const target = new URL(trimmed, base);
    return target.protocol === "http:" || target.protocol === "https:" ? target.href : null;
  } catch {
    return null;
  }
}

export function rewriteCss(css: string, handlers: CssRewriteHandlers): string {
  // css-tree tokens are contiguous and at most one per character, so types and
  // end offsets fit two typed arrays instead of one object per token.
  const types = new Uint8Array(css.length);
  const ends = new Uint32Array(css.length);
  let count = 0;
  tokenize(css, (type, _start, end) => {
    types[count] = type;
    ends[count] = end;
    count += 1;
  });
  const typeAt = (index: number) => (index < count ? types[index] : undefined);
  const startAt = (index: number) =>
    index === 0 ? 0 : index <= count ? (ends[index - 1] as number) : css.length;
  const endAt = (index: number) => (index < count ? (ends[index] as number) : css.length);
  const text = (index: number) => css.slice(startAt(index), endAt(index));
  const next = (index: number) => {
    let cursor = index + 1;
    while (typeAt(cursor) === tokenTypes.WhiteSpace || typeAt(cursor) === tokenTypes.Comment) {
      cursor += 1;
    }
    return cursor;
  };
  const functionName = (index: number) => ident.decode(text(index).slice(0, -1)).toLowerCase();

  /** Reads a `url()` or string reference starting at `index`. */
  const reference = (index: number): { value: string; endIndex: number } | null => {
    const type = typeAt(index);
    if (type === tokenTypes.Url) return { value: url.decode(text(index)), endIndex: index };
    if (type === tokenTypes.String) return { value: string.decode(text(index)), endIndex: index };
    if (type !== tokenTypes.Function || functionName(index) !== "url") return null;
    let close = next(index);
    while (close < count && typeAt(close) !== tokenTypes.RightParenthesis) close += 1;
    const argument = next(index);
    if (typeAt(argument) === tokenTypes.String) {
      return { value: string.decode(text(argument)), endIndex: close };
    }
    // An escaped name such as `u\72l(` is still a URL to the browser.
    const raw = css.slice(endAt(index), startAt(close));
    return { value: url.decode(`url(${raw})`), endIndex: close };
  };

  let output = "";
  let copied = 0;
  const replace = (startIndex: number, endIndex: number, replacement: string) => {
    output += css.slice(copied, startAt(startIndex)) + replacement;
    copied = endAt(endIndex);
  };

  // Open bracket functions, so bare strings are URLs only directly inside image-set().
  const open: string[] = [];
  for (let index = 0; index < count; index += 1) {
    switch (types[index]) {
      case tokenTypes.Url:
        replace(index, index, handlers.url(url.decode(text(index))));
        break;
      case tokenTypes.Function: {
        const name = functionName(index);
        const found = name === "url" ? reference(index) : null;
        if (found) {
          replace(index, found.endIndex, handlers.url(found.value));
          index = found.endIndex;
        } else {
          open.push(name);
        }
        break;
      }
      case tokenTypes.String: {
        const parent = open.at(-1);
        if (parent === "image-set" || parent === "-webkit-image-set") {
          replace(index, index, handlers.url(string.decode(text(index))));
        }
        break;
      }
      case tokenTypes.LeftParenthesis: {
        const scheme = handlers.colorScheme ? colorSchemeFeature(index) : null;
        if (scheme && handlers.colorScheme) {
          replace(index, scheme.endIndex, handlers.colorScheme(scheme.value));
          index = scheme.endIndex;
        } else {
          open.push("(");
        }
        break;
      }
      case tokenTypes.RightParenthesis:
        open.pop();
        break;
      case tokenTypes.Colon: {
        if (
          handlers.definedSelector &&
          typeAt(index + 1) === tokenTypes.Ident &&
          text(index + 1).toLowerCase() === "defined"
        ) {
          replace(index, index + 1, ":is(*)");
          index += 1;
        }
        break;
      }
      case tokenTypes.AtKeyword: {
        if (!handlers.importRule || ident.decode(text(index).slice(1)).toLowerCase() !== "import") {
          break;
        }
        const found = reference(next(index));
        if (!found) break;
        let end = found.endIndex + 1;
        let depth = 0;
        while (end < count) {
          const type = types[end];
          if (type === tokenTypes.Function || type === tokenTypes.LeftParenthesis) depth += 1;
          else if (type === tokenTypes.RightParenthesis) depth -= 1;
          else if (type === tokenTypes.Semicolon && depth === 0) break;
          end += 1;
        }
        const condition = css.slice(endAt(found.endIndex), startAt(end)).trim();
        replace(index, end, handlers.importRule(found.value, condition));
        index = end;
        break;
      }
      default:
        break;
    }
  }
  return output + css.slice(copied);

  function colorSchemeFeature(index: number): { value: "light" | "dark"; endIndex: number } | null {
    const feature = next(index);
    const colon = next(feature);
    const value = next(colon);
    const close = next(value);
    if (
      text(feature).toLowerCase() !== "prefers-color-scheme" ||
      typeAt(colon) !== tokenTypes.Colon ||
      typeAt(close) !== tokenTypes.RightParenthesis
    ) {
      return null;
    }
    const scheme = text(value).toLowerCase();
    return scheme === "light" || scheme === "dark" ? { value: scheme, endIndex: close } : null;
  }
}
