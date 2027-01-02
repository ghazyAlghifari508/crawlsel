import type { CSSProperties } from "react";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import {
  isCssLength,
  isSafeBoxShadow,
  isSafeColor,
  isSafeFontFamily,
  isSafeFontStyle,
  isSafeFontWeight,
  isSafeLineHeight,
  isSafeRadius,
  isSafeSpacingShorthand,
  isSafeTextTransform,
  parseBorderStyle,
} from "~/lib/css-safety";

type ComponentSpec = NonNullable<TemplateDesignPresentation["components"]>[number];
type ComponentVariant = NonNullable<ComponentSpec["variants"]>[number];

const COMPONENT_VISUAL_BUCKETS = [
  "containerProperties",
  "internalLayout",
  "dimensions",
  "typography",
  "colors",
  "spacing",
  "borders",
  "radius",
  "shadows",
] as const;

function collectProperties(
  component: ComponentSpec,
  variant?: ComponentVariant,
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const bucket of COMPONENT_VISUAL_BUCKETS) {
    const map = component[bucket];
    if (map) Object.assign(merged, map);
  }
  if (variant?.properties) Object.assign(merged, variant.properties);
  if (variant?.overrides) Object.assign(merged, variant.overrides);
  return merged;
}

function setIf<T extends keyof CSSProperties>(
  style: CSSProperties,
  key: T,
  value: CSSProperties[T],
) {
  style[key] = value;
}

/**
 * Builds a conservative specimen from documented component properties. Only
 * safe visual declarations are applied; layout-only and unsupported keys are
 * ignored so no component appearance is fabricated.
 */
export function componentSpecimenStyle(
  component: ComponentSpec,
  variant?: ComponentVariant,
): CSSProperties {
  const props = collectProperties(component, variant);
  const style: CSSProperties = {};

  for (const [rawKey, rawValue] of Object.entries(props)) {
    const key = rawKey.trim().toLowerCase();
    const value = rawValue.trim();
    if (!value) continue;
    if (key === "background-color" || key === "background" || key === "fill") {
      if (isSafeColor(value)) setIf(style, "backgroundColor", value);
    } else if (key === "color") {
      if (isSafeColor(value)) setIf(style, "color", value);
    } else if (key === "font-family") {
      if (isSafeFontFamily(value)) setIf(style, "fontFamily", value);
    } else if (key === "font-size") {
      if (isCssLength(value)) setIf(style, "fontSize", value);
    } else if (key === "font-weight") {
      if (isSafeFontWeight(value)) setIf(style, "fontWeight", value);
    } else if (key === "line-height") {
      if (isSafeLineHeight(value)) setIf(style, "lineHeight", value);
    } else if (key === "letter-spacing") {
      if (isCssLength(value)) setIf(style, "letterSpacing", value);
    } else if (key === "text-transform") {
      if (isSafeTextTransform(value)) setIf(style, "textTransform", value);
    } else if (key === "font-style") {
      if (isSafeFontStyle(value)) setIf(style, "fontStyle", value);
    } else if (key === "padding") {
      if (isSafeSpacingShorthand(value)) setIf(style, "padding", value);
    } else if (key === "gap") {
      if (isCssLength(value)) setIf(style, "gap", value);
    } else if (key === "row-gap") {
      if (isCssLength(value)) setIf(style, "rowGap", value);
    } else if (key === "column-gap") {
      if (isCssLength(value)) setIf(style, "columnGap", value);
    } else if (key === "border-radius") {
      if (isSafeRadius(value)) setIf(style, "borderRadius", value);
    } else if (key === "border") {
      const parts = value.split(/\s+/);
      if (parts.length >= 2) {
        const borderStyle = parseBorderStyle(parts[1] ?? "");
        const borderWidth = parts[0] ?? "";
        const borderColor = parts.slice(2).join(" ");
        if (
          borderStyle &&
          isCssLength(borderWidth) &&
          (borderColor === "" || isSafeColor(borderColor))
        ) {
          setIf(style, "borderStyle", borderStyle);
          setIf(style, "borderWidth", borderWidth);
          if (borderColor) setIf(style, "borderColor", borderColor);
        }
      }
    } else if (key === "border-width" || key === "border-style" || key === "border-color") {
      if (key === "border-width" && isCssLength(value)) setIf(style, "borderWidth", value);
      if (key === "border-style") {
        const borderStyle = parseBorderStyle(value);
        if (borderStyle) setIf(style, "borderStyle", borderStyle);
      }
      if (key === "border-color" && isSafeColor(value)) setIf(style, "borderColor", value);
    } else if (key === "box-shadow") {
      if (isSafeBoxShadow(value)) setIf(style, "boxShadow", value);
    } else if (key === "width" || key === "height") {
      const px = parseSinglePositivePx(value);
      if (px !== null && px <= 360) setIf(style, key, `${px}px`);
    } else if (key === "min-height" || key === "max-width") {
      if (isCssLength(value)) setIf(style, key === "min-height" ? "minHeight" : "maxWidth", value);
    }
  }
  return style;
}

function parseSinglePositivePx(value: string): number | null {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)px$/);
  if (!match?.[1]) return null;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export interface ComponentPropertyGroup {
  key: string;
  label: string;
  entries: [string, string][];
}

const PROPERTY_GROUP_LABELS: ReadonlyArray<[keyof ComponentSpec, string]> = [
  ["containerProperties", "Container"],
  ["internalLayout", "Internal layout"],
  ["dimensions", "Dimensions"],
  ["typography", "Typography"],
  ["colors", "Colors"],
  ["spacing", "Spacing"],
  ["borders", "Borders"],
  ["radius", "Radius"],
  ["shadows", "Shadows"],
  ["iconTreatment", "Icon treatment"],
  ["mediaTreatment", "Media treatment"],
];

/** Groups a component's documented property maps for direct display. */
export function componentPropertyGroups(component: ComponentSpec): ComponentPropertyGroup[] {
  const groups: ComponentPropertyGroup[] = [];
  for (const [bucket, label] of PROPERTY_GROUP_LABELS) {
    const map = component[bucket] as Record<string, string> | undefined;
    if (!map) continue;
    const entries = Object.entries(map);
    if (entries.length > 0) groups.push({ key: bucket, label, entries });
  }
  return groups;
}

export function variantPropertyEntries(variant: ComponentVariant): [string, string][] {
  const merged: Record<string, string> = {};
  if (variant.properties) Object.assign(merged, variant.properties);
  if (variant.overrides) Object.assign(merged, variant.overrides);
  return Object.entries(merged);
}

export interface AnatomyRow {
  id: string;
  name: string;
  role: string;
  description: string | null;
  depth: number;
  properties: [string, string][];
}

/** Flattens component anatomy with parent depth, bounded against cycles. */
export function anatomyRows(component: ComponentSpec): AnatomyRow[] {
  const parts = component.anatomy ?? [];
  const byId = new Map(parts.map((part) => [part.id, part]));
  return parts.map((part) => {
    let depth = 0;
    const seen = new Set<string>([part.id]);
    let parentId = part.parent;
    while (parentId && !seen.has(parentId) && depth < 8) {
      seen.add(parentId);
      const parent = byId.get(parentId);
      if (!parent) break;
      depth += 1;
      parentId = parent.parent;
    }
    return {
      id: part.id,
      name: part.name ?? part.role,
      role: part.role,
      description: part.description ?? null,
      depth,
      properties: part.properties ? Object.entries(part.properties) : [],
    };
  });
}
