import type { CSSProperties } from "react";
import { isValidCssColor } from "~/features/scrape/utils/design/md-css";

/**
 * Validators for applying untrusted design values as inline CSS on visual
 * specimens. Every value that reaches a style attribute passes through one of
 * these checks; anything else stays visible as authored text only.
 */

const CSS_LENGTH = /^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(px|rem|em|%|vw|vh|ch)$/;
const SAFE_DECLARATION_CHARS = /^[^;{}<>\\]+$/;
const UNSAFE_CSS_VALUE = /url\s*\(|expression\s*\(|javascript:|@import/i;

export function isCssLength(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "0" || CSS_LENGTH.test(trimmed);
}

export function isSafeFontFamily(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    SAFE_DECLARATION_CHARS.test(trimmed) &&
    !UNSAFE_CSS_VALUE.test(trimmed) &&
    /^[\w\s,'"\-\p{L}\p{M}]+$/u.test(trimmed)
  );
}

export function isSafeLineHeight(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "normal" || /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed) || isCssLength(trimmed);
}

export function isSafeFontWeight(value: string): boolean {
  const trimmed = value.trim();
  return (
    /^(?:normal|bold|bolder|lighter)$/i.test(trimmed) ||
    (/^\d+(?:\.\d+)?$/.test(trimmed) && Number(trimmed) >= 1 && Number(trimmed) <= 1000)
  );
}

export function isSafeColor(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || UNSAFE_CSS_VALUE.test(trimmed) || !SAFE_DECLARATION_CHARS.test(trimmed)) {
    return false;
  }
  return isValidCssColor(trimmed);
}

export function isSafeRadius(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || UNSAFE_CSS_VALUE.test(trimmed) || !SAFE_DECLARATION_CHARS.test(trimmed)) {
    return false;
  }
  const axes = trimmed.split("/");
  if (axes.length > 2) return false;
  return axes.every((axis) => {
    const parts = axis.trim().split(/\s+/).filter(Boolean);
    return (
      parts.length >= 1 &&
      parts.length <= 4 &&
      parts.every((part) => !part.startsWith("-") && isCssLength(part))
    );
  });
}

export function isSafeBoxShadow(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed !== "none" &&
    SAFE_DECLARATION_CHARS.test(trimmed) &&
    !UNSAFE_CSS_VALUE.test(trimmed)
  );
}

export function parseBorderStyle(value: string): CSSProperties["borderTopStyle"] | undefined {
  switch (value.trim()) {
    case "solid":
      return "solid";
    case "dashed":
      return "dashed";
    case "dotted":
      return "dotted";
    case "double":
      return "double";
    case "groove":
      return "groove";
    case "ridge":
      return "ridge";
    case "inset":
      return "inset";
    case "outset":
      return "outset";
    default:
      return undefined;
  }
}

export function isSafeTextTransform(value: string): boolean {
  return /^(none|uppercase|lowercase|capitalize)$/.test(value.trim());
}

export function isSafeFontStyle(value: string): boolean {
  return /^(normal|italic|oblique)$/.test(value.trim());
}

export function isSafeSpacingShorthand(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || UNSAFE_CSS_VALUE.test(trimmed) || !SAFE_DECLARATION_CHARS.test(trimmed)) {
    return false;
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  return parts.length >= 1 && parts.length <= 4 && parts.every((part) => isCssLength(part));
}

export function parseSinglePx(value: string): number {
  const match = value.trim().match(/^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)px$/);
  if (match?.[1] !== undefined) {
    const parsed = Number.parseFloat(match[1]);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return value.trim() === "0" ? 0 : Number.NaN;
}

/** Numeric part of a single length token, preserving its authored unit. */
export function parseScalarLength(
  value: string,
): { number: number; unit: string; raw: string } | null {
  const trimmed = value.trim();
  if (trimmed === "0") return { number: 0, unit: "", raw: trimmed };
  const match = trimmed.match(
    /^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(px|rem|em|%|vw|vh|ch)$/,
  );
  if (!match?.[1] || match[2] === undefined) return null;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed)) return null;
  return { number: parsed, unit: match[2], raw: trimmed };
}

/** First safe CSS length token in a shorthand, e.g. `10px 16px` -> `10px`. */
export function firstCssLengthToken(value: string): string | null {
  if (!isSafeSpacingShorthand(value)) return null;
  const first = value.trim().split(/\s+/)[0];
  return first && isCssLength(first) ? first : null;
}
