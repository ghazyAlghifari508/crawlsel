import { partitionDesignViews } from "~/features/scrape/services/design/shared-context";
import type {
  DesignTokenModel,
  ModelBorderToken,
  ModelColorToken,
  ModelComponent,
  ModelElevationToken,
  ModelRadiusToken,
  ModelSpacingToken,
  ModelSurface,
  ModelTypeEntry,
} from "~/features/scrape/types/design-model";
import type { PaletteGroupKey } from "~/features/scrape/utils/design/normalize-color";
import { parseSinglePx } from "./token-css";

export const TOKEN_PREVIEW_LIMIT = 12;

export interface TokenColorItem {
  token: ModelColorToken;
  captures: number;
}

export interface TokenColorGroup {
  key: PaletteGroupKey;
  colors: TokenColorItem[];
}

const COLOR_GROUP_ORDER: readonly PaletteGroupKey[] = [
  "text",
  "surface",
  "border",
  "brand",
  "semantic",
  "neutral",
];

export interface TokenSpacingGroup {
  property: "padding" | "gap" | "margin" | "max-width";
  tokens: ModelSpacingToken[];
  maxPx: number;
}

const SPACING_PROPERTY_ORDER: readonly TokenSpacingGroup["property"][] = [
  "padding",
  "gap",
  "margin",
  "max-width",
];

function dedupeBy<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function mergeWithCaptures<T>(
  sources: { items: T[]; viewIds: number[] }[],
  keyOf: (item: T) => string,
): { entry: T; captures: number }[] {
  const map = new Map<string, { entry: T; viewIds: Set<number> }>();
  for (const source of sources) {
    for (const item of source.items) {
      const key = keyOf(item);
      const existing = map.get(key);
      if (existing) {
        for (const id of source.viewIds) existing.viewIds.add(id);
      } else {
        map.set(key, { entry: item, viewIds: new Set(source.viewIds) });
      }
    }
  }
  return [...map.values()].map(({ entry, viewIds }) => ({ entry, captures: viewIds.size }));
}

export interface ScopedDesignTokens {
  colors: TokenColorItem[];
  typography: ModelTypeEntry[];
  typefaces: DesignTokenModel["typefaces"];
  spacing: ModelSpacingToken[];
  radii: ModelRadiusToken[];
  borders: ModelBorderToken[];
  surfaces: ModelSurface[];
  elevation: ModelElevationToken[];
  components: ModelComponent[];
  baseUnitPx: number;
  limitations: string[];
  provenance: DesignTokenModel["measurementProvenance"];
}

/**
 * Resolves DesignTokenModel directly (never Markdown or DesignInspectorModel)
 * for either all captures or a user-selected capture subset, preserving FIX-02
 * borders, fontStyle, textTransform, variableNames, and component properties.
 */
export function resolveScopedTokens(
  model: DesignTokenModel,
  viewIds?: readonly number[],
): ScopedDesignTokens {
  const views = model.views ?? [];
  const requested = viewIds && viewIds.length > 0 ? new Set(viewIds) : null;
  if (!views.length || !requested || requested.size >= views.length) {
    return {
      colors: mergeWithCaptures(
        [{ items: model.colors, viewIds: views.length ? views.map((v) => v.id) : [1] }],
        (c) => [c.value, c.role, c.group, c.confidence].join("|"),
      ).map(({ entry, captures }) => ({ token: entry, captures })),
      typography: dedupeTypography(model.typography),
      typefaces: model.typefaces,
      spacing: model.spacing,
      radii: dedupeRadii(model.radii),
      borders: model.borders,
      surfaces: model.surfaces,
      elevation: model.elevation,
      components: model.observedComponents,
      baseUnitPx: model.baseUnitPx,
      limitations: model.limitations,
      provenance: model.measurementProvenance,
    };
  }

  const { shared, specific } = partitionDesignViews(views);
  const selected = specific.filter((view) => requested.has(view.id));
  const allViewIds = views.map((view) => view.id);
  const sources = <T>(read: (m: DesignTokenModel) => T[]) => [
    { items: read(shared), viewIds: allViewIds },
    ...selected.map((view) => ({ items: read(view.model), viewIds: [view.id] })),
  ];
  const primarySelected = views.find((view) => requested.has(view.id))?.model ?? shared;

  return {
    colors: mergeWithCaptures(
      sources((m) => m.colors),
      (c) => [c.value, c.role, c.group, c.confidence].join("|"),
    ).map(({ entry, captures }) => ({ token: entry, captures })),
    typography: dedupeTypography(
      mergeWithCaptures(
        sources((m) => m.typography),
        (t) =>
          [
            t.fontFamily,
            t.fontSize,
            t.fontWeight,
            t.lineHeight,
            t.letterSpacing,
            t.fontStyle,
            t.textTransform,
          ].join("|"),
      ).map(({ entry }) => entry),
    ),
    typefaces: mergeWithCaptures(
      sources((m) => m.typefaces),
      (t) => [t.family, t.stack].join("|"),
    ).map(({ entry }) => entry),
    spacing: mergeWithCaptures(
      sources((m) => m.spacing),
      (s) => [s.property, s.value].join("|"),
    ).map(({ entry }) => entry),
    radii: dedupeRadii(
      mergeWithCaptures(
        sources((m) => m.radii),
        (r) => [r.purpose, r.value, r.pill === true].join("|"),
      ).map(({ entry }) => entry),
    ),
    borders: mergeWithCaptures(
      sources((m) => m.borders),
      (b) => [b.width, b.style, b.color].join("|"),
    ).map(({ entry }) => entry),
    surfaces: mergeWithCaptures(
      sources((m) => m.surfaces),
      (s) => s.value,
    ).map(({ entry }) => entry),
    elevation: mergeWithCaptures(
      sources((m) => m.elevation),
      (e) => e.value,
    ).map(({ entry }) => entry),
    components: mergeWithCaptures(
      sources((m) => m.observedComponents),
      (c) => c.name,
    ).map(({ entry }) => entry),
    baseUnitPx: primarySelected.baseUnitPx,
    limitations: [
      ...new Set([...shared.limitations, ...selected.flatMap((v) => v.model.limitations)]),
    ],
    provenance: primarySelected.measurementProvenance,
  };
}

export function groupMeasuredColors(colors: readonly TokenColorItem[]): TokenColorGroup[] {
  const buckets = new Map<PaletteGroupKey, TokenColorItem[]>();
  for (const item of colors) {
    const key = item.token.group;
    const bucket = buckets.get(key) ?? [];
    bucket.push(item);
    buckets.set(key, bucket);
  }
  return COLOR_GROUP_ORDER.filter((key) => buckets.has(key)).map((key) => ({
    key,
    colors: [...(buckets.get(key) ?? [])].sort((a, b) => b.token.frequency - a.token.frequency),
  }));
}

function dedupeTypography(entries: readonly ModelTypeEntry[]): ModelTypeEntry[] {
  return dedupeBy([...entries], (entry) =>
    [
      entry.fontFamily,
      entry.fontSize,
      entry.fontWeight,
      entry.lineHeight,
      entry.letterSpacing,
      entry.fontStyle,
      entry.textTransform,
    ].join("|"),
  ).sort((a, b) => b.fontSizePx - a.fontSizePx || b.frequency - a.frequency);
}

export function dedupeRadii(radii: readonly ModelRadiusToken[]): ModelRadiusToken[] {
  const map = new Map<string, ModelRadiusToken>();
  for (const token of radii) {
    const key = [token.value, token.pill === true ? "pill" : "exact"].join("|");
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...token, roles: [...token.roles] });
      continue;
    }
    existing.frequency += token.frequency;
    existing.roles = [...new Set([...existing.roles, ...token.roles])].slice(0, 6);
  }
  return [...map.values()].sort(
    (a, b) =>
      b.frequency - a.frequency ||
      (Number.isFinite(a.valuePx) ? a.valuePx : Number.MAX_SAFE_INTEGER) -
        (Number.isFinite(b.valuePx) ? b.valuePx : Number.MAX_SAFE_INTEGER),
  );
}

export function groupSpacing(tokens: readonly ModelSpacingToken[]): TokenSpacingGroup[] {
  const buckets = new Map<TokenSpacingGroup["property"], Map<string, ModelSpacingToken>>();
  for (const token of tokens) {
    const property = SPACING_PROPERTY_ORDER.find((entry) => entry === token.property);
    if (!property) continue;
    const byValue = buckets.get(property) ?? new Map<string, ModelSpacingToken>();
    const existing = byValue.get(token.value);
    if (existing) {
      existing.frequency += token.frequency;
      existing.roles = [...new Set([...existing.roles, ...token.roles])].slice(0, 6);
    } else {
      byValue.set(token.value, { ...token, roles: [...token.roles] });
    }
    buckets.set(property, byValue);
  }

  return SPACING_PROPERTY_ORDER.filter((property) => buckets.has(property)).map((property) => {
    const items = [...(buckets.get(property)?.values() ?? [])].sort((a, b) => {
      const aPx = parseSinglePx(a.value);
      const bPx = parseSinglePx(b.value);
      if (Number.isFinite(aPx) && Number.isFinite(bPx)) return aPx - bPx;
      if (Number.isFinite(aPx)) return -1;
      if (Number.isFinite(bPx)) return 1;
      return b.frequency - a.frequency;
    });
    const positivePx = items
      .map((item) => parseSinglePx(item.value))
      .filter((n) => Number.isFinite(n) && n > 0);
    const maxPx = positivePx.length > 0 ? Math.max(...positivePx) : 0;
    return { property, tokens: items, maxPx };
  });
}

export function hasAnyTokens(tokens: ScopedDesignTokens): boolean {
  return (
    tokens.colors.length > 0 ||
    tokens.typography.length > 0 ||
    tokens.typefaces.length > 0 ||
    tokens.spacing.length > 0 ||
    tokens.radii.length > 0 ||
    tokens.borders.length > 0 ||
    tokens.surfaces.length > 0 ||
    tokens.elevation.length > 0 ||
    tokens.components.length > 0
  );
}
