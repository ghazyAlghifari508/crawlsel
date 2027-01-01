import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import {
  addWarning,
  hasForbiddenKey,
  isSafeRecord,
  PARSER_LIMITS,
  type TokenCategory,
  truncate,
} from "./constants";
import type { AstCodeBlock } from "./markdown-ast";

export interface ParsedJsonToken {
  name: string;
  path: string[];
  authoredValue: string;
  type?: string;
  category: TokenCategory;
  description?: string;
  references: string[];
  codeBlockIndex: number;
  line: number;
  heading: string;
  compositeFields?: Record<string, string>;
}

export interface JsonParseResult {
  tokens: ParsedJsonToken[];
  warnings: string[];
}

const DTCG_REF_RE = /\{([^{}\s]+)\}/g;

function categoryFromTypeAndPath(type: string | undefined, path: readonly string[]): TokenCategory {
  const hint = `${type ?? ""} ${path.join(" ")}`.toLowerCase();
  if (/\b(?:colou?r|palette|ink|surface|bg|background|accent|brand)\b/.test(hint)) return "color";
  if (/\b(?:typography|font|text|leading|tracking|lineheight|letterspacing|type)\b/.test(hint)) {
    return "typography";
  }
  if (/\b(?:spacing|space|gap|padding|margin|dimension|size)\b/.test(hint)) return "spacing";
  if (/\b(?:radius|radii|corner|rounded)\b/.test(hint)) return "radius";
  if (/\b(?:border|stroke)\b/.test(hint)) return "border";
  if (/\b(?:shadow|elevation)\b/.test(hint)) return "shadow";
  if (/\b(?:transition|duration|cubicbezier|easing|motion|animation)\b/.test(hint)) return "motion";
  if (/\b(?:breakpoint|container|grid|layout|width)\b/.test(hint)) return "layout";
  return "other";
}

function formatDtcgValue(
  value: unknown,
): { text: string; composite?: Record<string, string> } | null {
  if (typeof value === "string") return { text: value.trim() };
  if (typeof value === "number" && Number.isFinite(value)) return { text: String(value) };
  if (typeof value === "boolean") return { text: String(value) };
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === "string" || typeof item === "number")) {
      return { text: value.join(", ") };
    }
    // Layered composite shadow array (DTCG 2025.10).
    const parts = value
      .map((item) => formatDtcgValue(item)?.text)
      .filter((part): part is string => Boolean(part));
    return parts.length > 0 ? { text: parts.join(", ") } : null;
  }
  if (!isSafeRecord<unknown>(value)) return null;

  // DTCG dimension object: { value: 16, unit: "px" }
  if (typeof value.value === "number" && typeof value.unit === "string") {
    return { text: `${value.value}${value.unit}` };
  }
  // DTCG color object: { colorSpace, components, alpha?, hex? }
  if (typeof value.hex === "string" && typeof value.colorSpace === "string") {
    const alpha = typeof value.alpha === "number" ? value.alpha : 1;
    if (alpha < 1 && Array.isArray(value.components) && value.colorSpace === "srgb") {
      const rgb = value.components.map((c) => Math.round((Number(c) || 0) * 255));
      return { text: `rgba(${rgb.join(", ")}, ${alpha})` };
    }
    return { text: value.hex };
  }

  // Composite object (typography, shadow, border, transition).
  const composite: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (hasForbiddenKey(k)) continue;
    const formatted = formatDtcgValue(v);
    if (formatted) composite[k] = formatted.text;
  }
  const entries = Object.entries(composite);
  if (entries.length === 0) return null;
  return {
    text: entries.map(([k, v]) => `${k}: ${v}`).join("; "),
    composite,
  };
}

function collectRefs(value: unknown, refs: Set<string>, depth: number): void {
  if (depth > 6) return;
  if (typeof value === "string") {
    for (const match of value.matchAll(DTCG_REF_RE)) {
      if (match[1]) refs.add(`{${match[1]}}`);
    }
    if (value.startsWith("#/")) refs.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, refs, depth + 1);
  } else if (isSafeRecord<unknown>(value)) {
    if (typeof value.$ref === "string" && value.$ref.startsWith("#/")) {
      refs.add(value.$ref);
    }
    for (const [k, v] of Object.entries(value)) {
      if (!hasForbiddenKey(k)) collectRefs(v, refs, depth + 1);
    }
  }
}

function hasSafeKeysRecursive(value: unknown, depth: number, warnings: string[]): boolean {
  if (depth > PARSER_LIMITS.maxJsonDepth) {
    addWarning(warnings, "JSON token block exceeded maximum nesting depth.");
    return false;
  }
  if (Array.isArray(value)) {
    return value.every((item) => hasSafeKeysRecursive(item, depth + 1, warnings));
  }
  if (!isSafeRecord<unknown>(value)) return true;
  for (const key of Object.keys(value)) {
    if (hasForbiddenKey(key)) {
      addWarning(warnings, `Unsafe JSON key "${key}" rejected to prevent prototype pollution.`);
      return false;
    }
    if (!hasSafeKeysRecursive(value[key], depth + 1, warnings)) return false;
  }
  return true;
}

function isTokenLikeObject(obj: Record<string, unknown>, path: readonly string[]): boolean {
  if (Object.hasOwn(obj, "$value") || Object.hasOwn(obj, "$ref")) return true;
  if (!Object.hasOwn(obj, "value") || Object.hasOwn(obj, "unit")) return false;
  // Require design-token context for non-DTCG legacy `value` objects.
  const cat = categoryFromTypeAndPath(typeof obj.type === "string" ? obj.type : undefined, path);
  if (cat !== "other") return true;
  if (typeof obj.value === "string") {
    return Boolean(
      normalizeColor(obj.value) ||
        /^-?(?:\d*\.)?\d+(?:px|rem|em|%|ms|s)$/.test(obj.value.trim()) ||
        /^\{[^{}]+\}$/.test(obj.value.trim()),
    );
  }
  return false;
}

function detectDtcgDocument(obj: Record<string, unknown>, depth = 0): boolean {
  if (depth > 4) return false;
  if (Object.hasOwn(obj, "$value") || Object.hasOwn(obj, "$type") || Object.hasOwn(obj, "$ref")) {
    return true;
  }
  for (const [key, val] of Object.entries(obj)) {
    if (hasForbiddenKey(key)) continue;
    if (isSafeRecord<unknown>(val) && detectDtcgDocument(val, depth + 1)) return true;
  }
  return false;
}

/**
 * Parses bounded JSON design-token blocks (DTCG `$value`/`$type`/`$ref` and
 * clearly typed token objects). Ignores arbitrary unrelated JSON examples.
 */
export function parseJsonTokenBlocks(
  blocks: readonly { block: AstCodeBlock; heading: string }[],
): JsonParseResult {
  const tokens: ParsedJsonToken[] = [];
  const warnings: string[] = [];

  for (const { block, heading } of blocks) {
    if (block.lang !== "json" && block.lang !== "json5") continue;
    if (block.lang === "json5") continue; // Strict JSON only; never evaluate JS literals.
    if (block.value.length > PARSER_LIMITS.maxJsonBytesPerBlock) {
      addWarning(warnings, `JSON block at line ${block.line} exceeded size limit and was skipped.`);
      continue;
    }
    if (tokens.length >= PARSER_LIMITS.maxTokens) {
      addWarning(warnings, "JSON token count reached configured limit.");
      break;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(block.value);
    } catch {
      continue;
    }
    if (!isSafeRecord<unknown>(parsed)) continue;
    if (!hasSafeKeysRecursive(parsed, 0, warnings)) continue;

    const isDtcg = detectDtcgDocument(parsed);
    const walkGroup = (
      obj: Record<string, unknown>,
      path: string[],
      inheritedType: string | undefined,
      depth: number,
    ): void => {
      if (depth > PARSER_LIMITS.maxJsonDepth || tokens.length >= PARSER_LIMITS.maxTokens) return;
      const groupType = typeof obj.$type === "string" ? obj.$type : inheritedType;

      if (path.length > 0 && isTokenLikeObject(obj, path)) {
        const hasDtcgVal = Object.hasOwn(obj, "$value");
        const hasRef = typeof obj.$ref === "string" && obj.$ref.startsWith("#/");
        if (!hasDtcgVal && !hasRef && !isDtcg) return;
        const rawVal = hasDtcgVal ? obj.$value : hasRef ? { $ref: obj.$ref } : obj.value;
        const formatted = formatDtcgValue(hasRef ? obj.$ref : rawVal);
        if (!formatted?.text) return;
        const tokenType =
          typeof obj.$type === "string"
            ? obj.$type
            : typeof obj.type === "string"
              ? obj.type
              : groupType;
        const refs = new Set<string>();
        collectRefs(hasRef ? obj.$ref : rawVal, refs, 0);
        const description =
          typeof obj.$description === "string"
            ? obj.$description
            : typeof obj.description === "string"
              ? obj.description
              : typeof obj.comment === "string"
                ? obj.comment
                : undefined;
        tokens.push({
          name: truncate(path.join("."), 120),
          path,
          authoredValue: truncate(formatted.text, 1_000),
          ...(tokenType ? { type: truncate(tokenType, 60) } : {}),
          category: categoryFromTypeAndPath(tokenType, path),
          ...(description ? { description: truncate(description, 1_000) } : {}),
          references: [...refs],
          codeBlockIndex: block.index,
          line: block.line,
          heading,
          ...(formatted.composite ? { compositeFields: formatted.composite } : {}),
        });
        return;
      }

      for (const [key, value] of Object.entries(obj)) {
        if (key.startsWith("$") || hasForbiddenKey(key)) continue;
        if (isSafeRecord<unknown>(value)) {
          walkGroup(value, [...path, key], groupType, depth + 1);
        }
      }
    };

    walkGroup(parsed, [], undefined, 0);
  }

  return { tokens, warnings };
}
