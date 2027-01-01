import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import { hasExternalCssUrl, isUnsafeCssValue } from "./constants";

export function findColumn(headers: readonly string[], pattern: RegExp): number {
  return headers.findIndex((header) => pattern.test(header.toLowerCase().trim()));
}

export function cleanCellValue(raw: string | undefined): string {
  return (raw ?? "").trim();
}

const COLOR_FUNCTION_RE =
  /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]+\))$/i;

const EMBEDDED_COLOR_RE =
  /(?<![a-zA-Z0-9_-])(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})(?![a-zA-Z0-9_-])|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]+\))/gi;

/**
 * Parses a standalone CSS color value using the shared FIX-12 Color.js + css-tree
 * normalizer. Rejects non-color hex IDs in untrusted prose unless context allows.
 */
function parseDesignColor(raw: string, allowBareHex: boolean): ReturnType<typeof normalizeColor> {
  const trimmed = raw.trim().replace(/^`|`$/g, "");
  if (!trimmed || trimmed.length > 200) return null;
  if (isUnsafeCssValue(trimmed) || hasExternalCssUrl(trimmed)) return null;
  if (!COLOR_FUNCTION_RE.test(trimmed)) return null;
  if (trimmed.startsWith("#") && !allowBareHex) return null;
  return normalizeColor(trimmed);
}

/**
 * Extracts color literals embedded in a string (such as a table cell or bullet)
 * when the surrounding section or declaration already provides color context.
 */
export function extractEmbeddedColors(
  text: string,
  allowBareHex: boolean,
): { raw: string; normalized: NonNullable<ReturnType<typeof normalizeColor>> }[] {
  const matches: { raw: string; normalized: NonNullable<ReturnType<typeof normalizeColor>> }[] = [];
  for (const match of text.matchAll(EMBEDDED_COLOR_RE)) {
    const raw = match[0];
    if (!raw) continue;
    // Avoid treating issue numbers (#123456) or git/anchor fragments inside URLs as colors.
    if (raw.startsWith("#")) {
      const idx = match.index ?? 0;
      const before = text.slice(Math.max(0, idx - 16), idx).toLowerCase();
      if (/\b(?:issue|pr|commit|ticket|bug|ref|id|sha|tag|release|build)\s*$/.test(before)) {
        continue;
      }
      if (/\//.test(before.slice(-3))) continue;
      if (!allowBareHex) continue;
    }
    const normalized = parseDesignColor(raw, allowBareHex);
    if (normalized) matches.push({ raw, normalized });
  }
  return matches;
}

const SINGLE_LENGTH_RE =
  /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vw|vh|vmin|vmax|ch|ex|cap|lh|cqw|cqh|pt)$/i;

export function isDimensionOrLength(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || isUnsafeCssValue(trimmed)) return false;
  if (trimmed === "0") return true;
  if (SINGLE_LENGTH_RE.test(trimmed)) return true;
  if (/^(?:clamp|min|max|calc)\([^;{}]+\)$/i.test(trimmed)) return true;
  const parts = trimmed.split(/\s+/);
  return (
    parts.length >= 2 &&
    parts.length <= 4 &&
    parts.every((part) => part === "0" || SINGLE_LENGTH_RE.test(part))
  );
}

export function isReferenceToken(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.includes("var(") || /^\{[^{}\s]+\}$/.test(trimmed) || /^#\/.+/.test(trimmed);
}
