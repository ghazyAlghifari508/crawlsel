import { createHash } from "node:crypto";
import { slug } from "~/features/scrape/utils/design/implementation-tokens";

export const DESIGN_MD_PARSER_VERSION = "1.0.0";

export const PARSER_LIMITS = {
  maxBytes: 1_000_000,
  maxLines: 30_000,
  maxAstNodes: 25_000,
  maxAstDepth: 32,
  maxSections: 200,
  maxTables: 200,
  maxTableRows: 2_000,
  maxCodeBlocks: 200,
  maxCssBytesPerBlock: 100_000,
  maxCssDeclarations: 1_000,
  maxJsonBytesPerBlock: 100_000,
  maxJsonDepth: 12,
  maxTokens: 600,
  maxColors: 400,
  maxReferenceDepth: 12,
  maxProcessingMs: 5_000,
} as const;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function hasForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key);
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export function normalizeHeading(raw: string): string {
  return raw
    .replace(/^\s*\d+(?:\.\d+)*[.):\-—–]?\s+/, "")
    .replace(/[`*_~[\]]/g, "")
    .replace(/[^\p{L}\p{N}\s&/+-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function uniqueId(prefix: string, raw: string, used: Set<string>): string {
  const base = `${prefix}-${slug(raw).slice(0, 50)}`;
  let candidate = base;
  for (let suffix = 2; used.has(candidate); suffix += 1) {
    candidate = `${base}-${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

const UNSAFE_CSS_RE =
  /(?:expression|behavior|-moz-binding|javascript|vbscript)\s*[:(]|data\s*:\s*text\/html/i;

export function isUnsafeCssValue(value: string): boolean {
  return UNSAFE_CSS_RE.test(value);
}

export function hasExternalCssUrl(value: string): boolean {
  return /url\(\s*["']?\s*(?:https?:)?\/\//i.test(value);
}

export function isPromptInjectionLine(text: string): boolean {
  return /\b(?:ignore|disregard|forget)\s+(?:all\s+|the\s+|your\s+)?(?:previous|prior|above|system)\s+instructions\b|\byou\s+are\s+now\s+(?:a|an)\b/i.test(
    text,
  );
}

export function isSafeRecord<T>(value: unknown): value is Record<string, T> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface ParseBudget {
  startedAt: number;
  maxMs: number;
}

export function createParseBudget(maxMs: number = PARSER_LIMITS.maxProcessingMs): ParseBudget {
  return { startedAt: Date.now(), maxMs };
}

export function isWithinBudget(budget: ParseBudget): boolean {
  return Date.now() - budget.startedAt <= budget.maxMs;
}

export function addWarning(warnings: string[], message: string): void {
  const clean = truncate(message, 400);
  if (clean && warnings.length < 200 && !warnings.includes(clean)) {
    warnings.push(clean);
  }
}

export type TokenCategory =
  | "color"
  | "typography"
  | "spacing"
  | "radius"
  | "border"
  | "shadow"
  | "motion"
  | "layout"
  | "other";
