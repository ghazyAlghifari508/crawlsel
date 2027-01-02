import type { CSSProperties } from "react";
import type {
  TemplateDesignOverviewPresentation,
  TemplateDesignPresentation,
} from "~/features/templates/types/design-presentation";
import {
  firstCssLengthToken,
  isCssLength,
  isSafeBoxShadow,
  isSafeColor,
  isSafeFontFamily,
  isSafeFontStyle,
  isSafeFontWeight,
  isSafeLineHeight,
  isSafeRadius,
  isSafeTextTransform,
  parseBorderStyle,
  parseScalarLength,
} from "~/lib/css-safety";

type ColorEntry = NonNullable<TemplateDesignPresentation["colors"]>["entries"][number];
type ColorGroup = NonNullable<NonNullable<TemplateDesignPresentation["colors"]>["groups"]>[number];
type FontEntry = NonNullable<TemplateDesignPresentation["typography"]>["fonts"][number];
type TypeScaleEntry = NonNullable<TemplateDesignPresentation["typography"]>["scale"][number];
type RadiusEntry = NonNullable<NonNullable<TemplateDesignPresentation["shapes"]>["radii"]>[number];
type BorderEntry = NonNullable<
  NonNullable<TemplateDesignPresentation["shapes"]>["borders"]
>[number];
type LayoutItem = NonNullable<TemplateDesignPresentation["layout"]>[number];
type MotionToken = NonNullable<NonNullable<TemplateDesignPresentation["motion"]>["tokens"]>[number];

/** Documented font families that resolve to bundled fonts, with a safe stack. */
const BUNDLED_FONT_STACKS: Readonly<Record<string, string>> = {
  inter: "var(--font-sans)",
  "inter variable": "var(--font-sans)",
  "uncut sans": "var(--font-heading)",
  "uncut sans variable": "var(--font-heading)",
  "jetbrains mono": "var(--font-mono)",
  "jetbrains mono variable": "var(--font-mono)",
};

export interface ColorGroupView {
  key: string;
  label: string | null;
  entries: ColorEntry[];
}

/**
 * Groups colors by authored group metadata without inventing roles. Explicit
 * groups keep their authored order; entries not referenced by any group are
 * grouped by their own authored `group` string, then left ungrouped.
 */
export function groupColors(
  entries: readonly ColorEntry[],
  groups: readonly ColorGroup[] | undefined,
): ColorGroupView[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const used = new Set<string>();
  const result: ColorGroupView[] = [];

  for (const group of groups ?? []) {
    const members: ColorEntry[] = [];
    for (const id of group.colorIds) {
      if (used.has(id)) continue;
      const entry = byId.get(id);
      if (!entry) continue;
      used.add(id);
      members.push(entry);
    }
    if (members.length > 0) {
      result.push({ key: group.key, label: group.label, entries: members });
    }
  }

  const leftoverByGroup = new Map<string, ColorEntry[]>();
  const ungrouped: ColorEntry[] = [];
  for (const entry of entries) {
    if (used.has(entry.id)) continue;
    const key = entry.group?.trim();
    if (key) {
      const list = leftoverByGroup.get(key) ?? [];
      list.push(entry);
      leftoverByGroup.set(key, list);
    } else {
      ungrouped.push(entry);
    }
  }
  for (const [key, members] of leftoverByGroup) {
    result.push({ key: `entry-${key}`, label: key, entries: members });
  }
  if (ungrouped.length > 0) {
    result.push({ key: "ungrouped", label: null, entries: ungrouped });
  }
  return result;
}

/** Resolves the authored CSS stack for a font family entry, if safe. */
export function resolveFontStack(font: Pick<FontEntry, "family" | "authoredStack">): string | null {
  const candidates = [font.authoredStack, font.family].filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  for (const candidate of candidates) {
    if (isSafeFontFamily(candidate)) return candidate.trim();
  }
  return null;
}

export interface FontPreviewInfo {
  /** Font family CSS value applied to specimens, or null when unavailable. */
  cssFamily: string | null;
  /** True when the documented primary family is not bundled locally. */
  fallback: boolean;
}

/**
 * Maps a documented font family name to a CSS value. Bundled families use the
 * application's loaded stack; other safe families are preserved verbatim so
 * the browser falls back naturally without downloading anything.
 */
export function fontPreviewInfo(
  font: Pick<FontEntry, "family" | "authoredStack"> | undefined,
  rawFamily: string | undefined,
): FontPreviewInfo {
  const familyName = (font?.family ?? rawFamily ?? "").trim();
  const lower = familyName.toLowerCase();
  const bundled = BUNDLED_FONT_STACKS[lower];
  if (bundled) return { cssFamily: bundled, fallback: false };
  if (font) {
    const stack = resolveFontStack(font);
    if (stack) return { cssFamily: stack, fallback: true };
  }
  if (rawFamily && isSafeFontFamily(rawFamily)) {
    return { cssFamily: rawFamily.trim(), fallback: true };
  }
  return { cssFamily: null, fallback: false };
}

/** Finds the font entry referenced by a type scale row. */
export function resolveTypeFont(
  entry: TypeScaleEntry,
  fonts: readonly FontEntry[],
): FontEntry | undefined {
  if (entry.fontFamilyRef) {
    const byId = fonts.find((font) => font.id === entry.fontFamilyRef);
    if (byId) return byId;
  }
  const family = entry.fontFamily?.trim().toLowerCase();
  if (!family) return undefined;
  const first =
    family
      .split(",")[0]
      ?.trim()
      .replace(/^["']|["']$/g, "")
      .toLowerCase() ?? "";
  return fonts.find((font) => {
    const name = font.family.toLowerCase();
    return name === family || name === first;
  });
}

export interface TypeSpecimenStyle {
  style: CSSProperties;
  fallback: boolean;
  hasAnyStyle: boolean;
}

/** Builds a validated inline style for a documented typography row. */
export function buildTypeSpecimenStyle(
  entry: TypeScaleEntry,
  fonts: readonly FontEntry[],
): TypeSpecimenStyle {
  const style: CSSProperties = {};
  const font = resolveTypeFont(entry, fonts);
  const preview = fontPreviewInfo(font, entry.fontFamily);
  if (preview.cssFamily) style.fontFamily = preview.cssFamily;

  if (entry.fontSize && isCssLength(entry.fontSize)) style.fontSize = entry.fontSize;
  if (entry.fontWeight && isSafeFontWeight(entry.fontWeight)) style.fontWeight = entry.fontWeight;
  if (entry.lineHeight && isSafeLineHeight(entry.lineHeight)) style.lineHeight = entry.lineHeight;
  if (entry.letterSpacing && entry.letterSpacing !== "normal" && isCssLength(entry.letterSpacing)) {
    style.letterSpacing = entry.letterSpacing;
  }
  if (entry.fontStyle && isSafeFontStyle(entry.fontStyle)) style.fontStyle = entry.fontStyle;
  if (entry.textTransform && isSafeTextTransform(entry.textTransform)) {
    style.textTransform = entry.textTransform;
  }
  return {
    style,
    fallback: preview.fallback,
    hasAnyStyle: Object.keys(style).length > 0,
  };
}

/** Authored metrics line for a typography row, preserving documented units. */
export function typographyMetrics(entry: TypeScaleEntry, separator: string): string {
  const parts = [
    entry.fontFamily ?? null,
    entry.fontSize ?? null,
    entry.fontWeight ? `weight ${entry.fontWeight}` : null,
    entry.lineHeight ? `line height ${entry.lineHeight}` : null,
    entry.letterSpacing && entry.letterSpacing !== "normal"
      ? `tracking ${entry.letterSpacing}`
      : null,
    entry.fontStyle && entry.fontStyle !== "normal" ? entry.fontStyle : null,
    entry.textTransform && entry.textTransform !== "none" ? entry.textTransform : null,
  ].filter((part): part is string => Boolean(part));
  return parts.join(separator);
}

export interface SpacingScaleInfo {
  maxByUnit: Map<string, number>;
}

/** Precomputes per-unit maxima so spacing bars stay proportional within a unit. */
export function spacingScaleInfo(values: readonly string[]): SpacingScaleInfo {
  const maxByUnit = new Map<string, number>();
  for (const value of values) {
    const parsed = parseScalarLength(value);
    if (!parsed || parsed.number <= 0) continue;
    const key = parsed.unit || "unitless";
    maxByUnit.set(key, Math.max(maxByUnit.get(key) ?? 0, parsed.number));
  }
  return { maxByUnit };
}

export interface SpacingBar {
  /** Percent width within the track; null for zero, non-scalar or shorthand. */
  widthPct: number | null;
  zero: boolean;
  /** First authored length token when the value is a multi-value shorthand. */
  firstToken: string | null;
}

export function spacingBar(value: string, scale: SpacingScaleInfo): SpacingBar {
  const parsed = parseScalarLength(value);
  if (parsed) {
    if (parsed.number === 0) return { widthPct: null, zero: true, firstToken: null };
    if (parsed.number < 0) return { widthPct: null, zero: false, firstToken: null };
    const max = scale.maxByUnit.get(parsed.unit || "unitless") ?? parsed.number;
    const pct = max > 0 ? Math.max(2, Math.min(100, (parsed.number / max) * 100)) : 2;
    return { widthPct: Number(pct.toFixed(2)), zero: false, firstToken: null };
  }
  return { widthPct: null, zero: false, firstToken: firstCssLengthToken(value) };
}

export interface RadiusSpecimen {
  cssRadius: string | undefined;
  shape: "rounded" | "pill" | "circle" | "ellipse";
}

/** Maps documented radius values and shapes to a safe specimen shape. */
export function radiusSpecimen(entry: RadiusEntry): RadiusSpecimen {
  const raw = entry.resolvedValue ?? entry.authoredValue;
  const shape = entry.shape;
  if (shape === "circle") return { cssRadius: "50%", shape: "circle" };
  if (shape === "ellipse") return { cssRadius: "50%", shape: "ellipse" };
  if (shape === "pill") return { cssRadius: "9999px", shape: "pill" };
  if (shape === "square") return { cssRadius: "0px", shape: "rounded" };
  if (isSafeRadius(raw)) {
    return { cssRadius: raw.trim(), shape: "rounded" };
  }
  return { cssRadius: undefined, shape: "rounded" };
}

/** Safe inline border for a documented border token, or null if incomplete. */
export function borderPreviewStyle(entry: BorderEntry): CSSProperties | null {
  const style = entry.style ? parseBorderStyle(entry.style) : undefined;
  if (!style) return null;
  if (entry.color && !isSafeColor(entry.color)) return null;
  if (entry.width && !isCssLength(entry.width)) return null;
  if (!entry.width && !entry.color && !entry.style) return null;
  const result: CSSProperties = { borderTopStyle: style };
  if (entry.width) result.borderTopWidth = entry.width;
  if (entry.color) result.borderTopColor = entry.color;
  return result;
}

export function borderDisplayValue(entry: BorderEntry): string | null {
  if (entry.authoredValue) return entry.authoredValue;
  const parts = [entry.width, entry.style, entry.color].filter(
    (part): part is string => typeof part === "string" && part.length > 0,
  );
  return parts.length > 0 ? parts.join(" ") : null;
}

/** Safe swatch paint for an authored color value; null means no preview. */
export function colorPaint(value: string): CSSProperties | null {
  return isSafeColor(value) ? { backgroundColor: value.trim() } : null;
}

export function surfacePaint(value: string): CSSProperties | null {
  return isSafeColor(value) ? { backgroundColor: value.trim() } : null;
}

export function elevationShadow(value: string | undefined): CSSProperties | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!isSafeBoxShadow(trimmed)) return null;
  return { boxShadow: trimmed };
}

/** Authored overview fields distinct from the metadata description already shown. */
export function overviewNarrative(overview: TemplateDesignOverviewPresentation | undefined): {
  identity: string[];
  principles: string[];
  appearance: string | null;
  personality: string[];
} {
  if (!overview) return { identity: [], principles: [], appearance: null, personality: [] };
  const identity = [overview.visualIdentity, overview.philosophy, overview.summary].filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  return {
    identity,
    principles: overview.principles ?? [],
    appearance: overview.appearance ?? null,
    personality: overview.personality ?? [],
  };
}

export function layoutDisplayValue(item: LayoutItem): string | null {
  if (item.value) return item.value;
  if (item.properties) {
    const entries = Object.entries(item.properties);
    if (entries.length > 0) {
      return entries.map(([key, value]) => `${key}: ${value}`).join("; ");
    }
  }
  return null;
}

export function layoutWidthSpecimen(item: LayoutItem): string | null {
  const candidate = item.value ?? item.properties?.["max-width"] ?? item.properties?.width;
  if (!candidate) return null;
  return isCssLength(candidate) ? candidate.trim() : null;
}

export function motionDurationMs(token: MotionToken): number | null {
  const candidate = token.resolvedValue ?? token.authoredValue;
  const match = candidate.match(/(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
  if (!match?.[1] || !match[2]) return null;
  const amount = Number.parseFloat(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return match[2].toLowerCase() === "s" ? amount * 1000 : amount;
}

export type { ColorEntry, FontEntry, TypeScaleEntry };
