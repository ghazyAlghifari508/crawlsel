import { normalizeColor } from "~/features/scrape/utils/design/color-parse";

// Value validation for the AI synthesis step.
//
// The measured vocabulary is read back from the exact evidence payload the
// model received, so a faithfully copied value always passes. Prose is checked
// for the value classes with an exact syntax (colour and length literals) and
// for font families named in an explicit family position. This is not a proof
// against fabrication; the deterministic tables remain the authority.

export interface EvidenceVocabulary {
  counts: { color: number; typography: number; typeface: number; spacing: number; radius: number };
  colors: Set<string>;
  lengths: Set<string>;
  /** Measured family names, lowercased without quotes, spaces or hyphens. */
  families: Set<string>;
  /** Words that name roles or components, never a typeface. */
  descriptors: Set<string>;
}

const COLOR_LITERAL =
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-z])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\([^)]*\)/gi;
const LENGTH_LITERAL =
  /(?<![\w.])-?(?:\d*\.)?\d+(?:e[+-]?\d+)?(?:px|rem|em|vh|vw|vmin|vmax|ch|pt)\b|(?<![\w.])-?(?:\d*\.)?\d+%/gi;

const GENERIC_FAMILIES = new Set(
  [
    "serif",
    "sans-serif",
    "monospace",
    "cursive",
    "fantasy",
    "system-ui",
    "ui-sans-serif",
    "ui-serif",
    "ui-monospace",
    "ui-rounded",
    "inherit",
    "initial",
    "unset",
    "revert",
  ].map(familyKey),
);

const DESCRIPTOR_WORDS = [
  "a",
  "an",
  "the",
  "this",
  "that",
  "these",
  "its",
  "their",
  "one",
  "each",
  "no",
  "use",
  "set",
  "keep",
  "apply",
  "ui",
  "web",
  "system",
  "custom",
  "variable",
  "icon",
  "google",
  "sans",
  "serif",
  "mono",
  "monospace",
  "primary",
  "secondary",
  "main",
  "same",
  "measured",
  "computed",
  "declared",
  "requested",
  "observed",
  "captured",
  "css",
  "html",
  "brand",
  "fallback",
  "default",
  "english",
  "title",
  "case",
  "stack",
  "stacks",
  "family",
  "families",
  "loading",
  "hierarchy",
  "scale",
];

function familyKey(value: string): string {
  return value
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "");
}

function lengthKey(value: string): string {
  const match = value.toLowerCase().match(/^(-?[\d.]+(?:e[+-]?\d+)?)(.*)$/);
  return match ? `${Number(match[1])}${match[2]}` : value.toLowerCase();
}

function colorKey(value: string): string {
  const normalized = normalizeColor(value);
  return normalized ? normalized.key : value.toLowerCase().replace(/\s+/g, "");
}

function walk(value: unknown, key: string, visit: (text: string, key: string) => void): void {
  if (typeof value === "string") {
    visit(value, key);
  } else if (Array.isArray(value)) {
    for (const entry of value) walk(entry, key, visit);
  } else if (value !== null && typeof value === "object") {
    for (const [childKey, entry] of Object.entries(value)) walk(entry, childKey, visit);
  }
}

/** Reads the measured vocabulary from the serialized evidence payload. */
export function buildEvidenceVocabulary(payload: string): EvidenceVocabulary {
  const root: unknown = JSON.parse(payload);
  const vocabulary: EvidenceVocabulary = {
    counts: { color: 0, typography: 0, typeface: 0, spacing: 0, radius: 0 },
    colors: new Set(),
    lengths: new Set(),
    families: new Set(),
    descriptors: new Set(DESCRIPTOR_WORDS),
  };
  if (root !== null && typeof root === "object") {
    const entries = new Map(Object.entries(root));
    const size = (key: string): number => {
      const array: unknown = entries.get(key);
      return Array.isArray(array) ? array.length : 0;
    };
    vocabulary.counts = {
      color: size("colors"),
      typography: size("typography"),
      typeface: size("typefaces"),
      spacing: size("spacing"),
      radius: size("radii"),
    };
  }
  walk(root, "", (text, key) => {
    for (const match of text.matchAll(COLOR_LITERAL)) vocabulary.colors.add(colorKey(match[0]));
    for (const match of text.replace(COLOR_LITERAL, "").matchAll(LENGTH_LITERAL))
      vocabulary.lengths.add(lengthKey(match[0]));
    if (key === "family" || key === "stack" || key === "font-family")
      for (const family of text.split(",")) vocabulary.families.add(familyKey(family));
    if (key === "role" || key === "name" || key === "roles" || key === "elementRoles")
      for (const word of text.toLowerCase().split(/\W+/)) vocabulary.descriptors.add(word);
  });
  vocabulary.families.delete("");
  return vocabulary;
}

// Family positions. Each is explicit enough that ordinary prose about fonts,
// such as "computed font-family stacks", names no family.
const FAMILY_DECLARATION = /\bfont(?:-|\s)family\s*:\s*([^.;()\n]+)/gi;
const QUOTED_BEFORE = /["'`“‘]([^"'`”’\n]{2,60})["'`”’]\s+(?:font|typeface)\b/gi;
const QUOTED_AFTER = /\b(?:font|font family|typeface)\s+["'`“‘]([^"'`”’\n]{2,60})["'`”’]/gi;
const PROPER = "[A-Z][A-Za-z0-9]*(?:[ -][A-Z0-9][A-Za-z0-9]*){0,3}";
const NAME_BEFORE = new RegExp(`(?<![\\w-])(${PROPER})\\s+(?=(?:[Ff]ont|[Tt]ypeface)s?\\b)`, "g");
const NAME_AFTER_PREPOSITION = new RegExp(
  `\\b(?:[Ss]et|[Uu]se|[Rr]ender|[Dd]isplay|[Ss]tyle|[Aa]pply|[Ww]rite|[Cc]hoose|[Kk]eep)\\b[^.]{0,60}?\\b(?:in|with|as)\\s+(${PROPER})`,
  "g",
);
const TYPOGRAPHY_CONTEXT =
  /\b(?:font|fonts|typeface|type|typographic|typography|heading|headings|title|titles|body|copy|label|labels|text|display|caption)\b/i;

function familyCandidates(text: string): string[] {
  const candidates: string[] = [];
  for (const match of text.matchAll(FAMILY_DECLARATION))
    for (const part of (match[1] ?? "").split(",")) {
      const name = part.trim();
      if (/^["'`A-Z-]/.test(name) || /^[a-z]+(?:-[a-z]+)+$/.test(name)) candidates.push(name);
    }
  for (const pattern of [QUOTED_BEFORE, QUOTED_AFTER])
    for (const match of text.matchAll(pattern)) candidates.push(match[1] ?? "");
  for (const match of text.matchAll(NAME_BEFORE)) candidates.push(match[1] ?? "");
  if (TYPOGRAPHY_CONTEXT.test(text))
    for (const match of text.matchAll(NAME_AFTER_PREPOSITION)) candidates.push(match[1] ?? "");
  return candidates;
}

// A capitalised phrase names a family only after role and filler words are
// removed, so "The Body font" names nothing and "Use Inter font" names Inter.
function unmeasuredFamily(candidate: string, vocabulary: EvidenceVocabulary): string | null {
  const words = candidate.trim().split(/\s+/);
  while (words.length && vocabulary.descriptors.has((words[0] ?? "").toLowerCase())) words.shift();
  const name = words.join(" ");
  const key = familyKey(name);
  if (!key || GENERIC_FAMILIES.has(key) || vocabulary.families.has(key)) return null;
  if (words.every((word) => vocabulary.descriptors.has(word.toLowerCase()))) return null;
  // A shortened spelling of a measured family, e.g. "Uncut Sans" for
  // "Uncut Sans Variable".
  for (const family of vocabulary.families) if (family.startsWith(key)) return null;
  return name;
}

/** Returns one message per value in the text that the evidence never contained. */
export function findUnsupportedValues(text: string, vocabulary: EvidenceVocabulary): string[] {
  const issues: string[] = [];
  for (const [literal] of text.matchAll(COLOR_LITERAL))
    if (!vocabulary.colors.has(colorKey(literal)))
      issues.push(`Prose cites colour ${literal}, which was not measured.`);
  for (const [literal] of text.replace(COLOR_LITERAL, "").matchAll(LENGTH_LITERAL))
    if (!vocabulary.lengths.has(lengthKey(literal)))
      issues.push(`Prose cites measurement ${literal}, which was not measured.`);
  const families = new Set<string>();
  for (const candidate of familyCandidates(text)) {
    const family = unmeasuredFamily(candidate, vocabulary);
    if (family) families.add(family);
  }
  for (const family of families)
    issues.push(`Prose names font family ${family}, which was not measured.`);
  return issues;
}
