import { type DesignLanguage, designLanguageSchema } from "~/features/scrape/types/design-language";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import {
  buildDocumentTokenRegistries,
  clampedShapeRadius,
  semanticColorRole,
  typeRole,
} from "~/features/scrape/utils/design/implementation-tokens";
import { primaryFontFamily } from "~/features/scrape/utils/design/normalize-typography";
import {
  type TemplateDesignDataV2,
  templateDesignDataV2Schema,
} from "~/features/templates/types/design-data-v2";
import { DESIGN_MD_PARSER_VERSION, sha256Hex, truncate, uniqueId } from "./design-parser/constants";

type ColorEntry = NonNullable<TemplateDesignDataV2["colors"]>["entries"][number];
type FontEntry = NonNullable<TemplateDesignDataV2["typography"]>["fonts"][number];
type ScaleEntry = NonNullable<TemplateDesignDataV2["typography"]>["scale"][number];
type ComponentSpec = NonNullable<TemplateDesignDataV2["components"]>[number];
type AnatomyRole = NonNullable<ComponentSpec["anatomy"]>[number]["role"];

function mapAnatomyRole(role: string): AnatomyRole {
  const map: Record<string, AnatomyRole> = {
    root: "container",
    label: "label",
    "leading-icon": "leading-content",
    "trailing-icon": "trailing-content",
    icon: "icon",
    media: "media",
    heading: "heading",
    "supporting-text": "supporting-text",
    control: "control",
    separator: "separator",
    container: "nested-surface",
  };
  return map[role] ?? "container";
}

function colorGroupForRole(role: string): string {
  if (role.includes("text") || role === "action-label") return "text";
  if (role === "border") return "border";
  if (role.includes("surface") || role === "canvas") return "surface";
  if (role.includes("action") || role === "accent") return "brand";
  return "neutral";
}

/**
 * Adapts a validated FIX-12/13 canonical `DesignLanguage` directly into
 * `TemplateDesignDataV2` without reparsing Markdown, calling AI, or invoking
 * a browser. Associates the adapted output with the exact `design_md` SHA-256.
 */
export function adaptCanonicalDesignLanguage(input: {
  language: DesignLanguage;
  sourceBytes: Uint8Array;
  sourceUrl?: string;
  capturedAt?: string;
  now?: () => Date;
}): TemplateDesignDataV2 {
  const validatedLanguage = designLanguageSchema.parse(input.language);
  const view = validatedLanguage.views[0];
  if (!view) {
    throw new Error("Canonical design language must contain at least one view.");
  }
  const registries = buildDocumentTokenRegistries(validatedLanguage);
  const registry = registries.views[0];
  const sourceSha = sha256Hex(input.sourceBytes);
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input.sourceBytes);
  const lineCount = text.split(/\r\n|\r|\n/).length;
  const nowIso = (input.now?.() ?? new Date()).toISOString();

  const colorIds = new Set<string>();
  const colorEntries: ColorEntry[] = [];
  for (const alias of view.aliases) {
    const paint = view.paints.find((entry) => entry.id === alias.paint);
    if (!paint) continue;
    const tokenName = registry?.colorNames.get(alias.id);
    const primName = registry?.paintNames.get(alias.paint);
    const role = semanticColorRole(view, alias);
    const parsedColor = normalizeColor(paint.value);
    const id = uniqueId("color", tokenName ?? role, colorIds);
    colorEntries.push({
      id,
      ...(tokenName ? { tokenName } : {}),
      name: truncate(role.replace(/-/g, " "), 120),
      authoredValue: truncate(paint.value, 1_000),
      ...(parsedColor
        ? {
            normalizedValue: parsedColor.inSrgbGamut ? parsedColor.css : parsedColor.original,
            colorSpace: parsedColor.space,
            alpha: Number(parsedColor.a.toFixed(4)),
            hasAlpha: parsedColor.hasAlpha,
            inSrgbGamut: parsedColor.inSrgbGamut,
            previewLimited: !parsedColor.inSrgbGamut,
          }
        : { previewLimited: true }),
      role: truncate(role, 120),
      group: colorGroupForRole(role),
      ...(primName ? { reference: `var(${primName})` } : {}),
      resolvedValue: truncate(paint.value, 1_000),
    });
  }

  const groupMap = new Map<string, string[]>();
  for (const entry of colorEntries) {
    if (!entry.group) continue;
    const bucket = groupMap.get(entry.group) ?? [];
    bucket.push(entry.id);
    groupMap.set(entry.group, bucket);
  }

  const fonts: FontEntry[] = [];
  const fontsByFamily = new Map<string, FontEntry>();
  const fontIds = new Set<string>();
  const scale: ScaleEntry[] = [];
  const scaleIds = new Set<string>();

  for (const style of view.typography) {
    const stack = style.properties["font-family"];
    const weight = style.properties["font-weight"];
    let fontFamilyRef: string | undefined;
    if (stack) {
      const family = primaryFontFamily(stack) || stack;
      const key = family.toLowerCase();
      const existing = fontsByFamily.get(key);
      if (existing) {
        fontFamilyRef = existing.id;
        if (weight)
          existing.weights = [...new Set([...(existing.weights ?? []), weight])].slice(0, 20);
      } else {
        const fid = uniqueId("font", family, fontIds);
        const fallbacks = stack
          .split(",")
          .slice(1, 10)
          .map((part) => part.trim().replace(/^["']|["']$/g, ""))
          .filter(Boolean);
        const entry: FontEntry = {
          id: fid,
          family: truncate(family, 120),
          authoredStack: truncate(stack, 1_000),
          ...(fallbacks.length > 0 ? { fallbacks } : {}),
          ...(weight ? { weights: [truncate(weight, 60)] } : {}),
        };
        fonts.push(entry);
        fontsByFamily.set(key, entry);
        fontFamilyRef = fid;
      }
    }
    const sid = uniqueId("type", typeRole(style), scaleIds);
    scale.push({
      id: sid,
      name: truncate(typeRole(style), 120),
      ...(style.roles[0] ? { role: truncate(style.roles[0], 120) } : {}),
      ...(stack ? { fontFamily: truncate(stack, 120) } : {}),
      ...(fontFamilyRef ? { fontFamilyRef } : {}),
      ...(style.properties["font-size"]
        ? { fontSize: truncate(style.properties["font-size"], 120) }
        : {}),
      ...(weight ? { fontWeight: truncate(weight, 60) } : {}),
      ...(style.properties["line-height"]
        ? { lineHeight: truncate(style.properties["line-height"], 120) }
        : {}),
      ...(style.properties["letter-spacing"]
        ? { letterSpacing: truncate(style.properties["letter-spacing"], 120) }
        : {}),
      ...(style.properties["font-style"]
        ? { fontStyle: truncate(style.properties["font-style"], 60) }
        : {}),
      ...(style.properties["text-transform"]
        ? { textTransform: truncate(style.properties["text-transform"], 60) }
        : {}),
      ...(style.properties["font-feature-settings"]
        ? { fontFeatureSettings: truncate(style.properties["font-feature-settings"], 200) }
        : {}),
    });
  }

  const spaceIds = new Set<string>();
  const spacingScale = view.spacing.slice(0, 200).map((item) => ({
    id: uniqueId("space", `${item.roles[0] ?? "space"}-${item.property}`, spaceIds),
    name: truncate(`${item.roles[0] ?? "space"} ${item.property}`, 120),
    property: truncate(item.property, 120),
    authoredValue: truncate(item.value, 1_000),
  }));

  const radiusIds = new Set<string>();
  const radii = view.shapes.slice(0, 120).map((item) => ({
    id: uniqueId("radius", item.roles[0] ?? "shape", radiusIds),
    name: truncate(item.roles[0] ?? "Shape", 120),
    authoredValue: clampedShapeRadius(item.value, item.shape)
      ? "Fully rounded"
      : truncate(item.value, 1_000),
    ...(item.shape ? { shape: item.shape } : {}),
  }));

  const borderIds = new Set<string>();
  const borders = view.borders.slice(0, 120).map((item) => ({
    id: uniqueId("border", item.roles[0] ?? "boundary", borderIds),
    name: truncate(item.roles[0] ?? "Border", 120),
    width: truncate(item.width, 120),
    style: truncate(item.style, 60),
    color: truncate(item.color, 120),
    authoredValue: truncate(`${item.width} ${item.style} ${item.color}`, 1_000),
  }));

  const surfIds = new Set<string>();
  const surfaces = view.paints
    .filter((paint) =>
      paint.roles.some(
        (role) => role === "canvas" || role === "surface" || role === "elevated-surface",
      ),
    )
    .slice(0, 80)
    .map((paint) => {
      const role = paint.roles.includes("canvas")
        ? ("canvas" as const)
        : paint.roles.includes("elevated-surface")
          ? ("elevated" as const)
          : ("surface" as const);
      return {
        id: uniqueId("surface", role, surfIds),
        name: role.charAt(0).toUpperCase() + role.slice(1),
        role,
        authoredValue: truncate(paint.value, 1_000),
      };
    });

  const elevIds = new Set<string>();
  const elevation = view.shadows.slice(0, 60).map((item) => ({
    id: uniqueId("elev", item.roles[0] ?? "shadow", elevIds),
    name: truncate(item.roles[0] ?? "Shadow", 120),
    authoredValue: truncate(item.value, 1_000),
  }));

  const compIds = new Set<string>();
  const components: ComponentSpec[] = view.components.slice(0, 120).map((family) => {
    const id = uniqueId("comp", family.role, compIds);
    const firstVariant = family.variants[0];
    return {
      id,
      name: truncate(family.role === "cta" ? "Action controls" : family.role, 120),
      family: truncate(family.role, 120),
      ...(family.sharedRootStyles ? { containerProperties: family.sharedRootStyles } : {}),
      ...(firstVariant
        ? {
            anatomy: firstVariant.parts.slice(0, 40).map((part) => ({
              id: truncate(part.id, 120),
              role: mapAnatomyRole(part.role),
              ...(part.parent ? { parent: truncate(part.parent, 120) } : {}),
              ...(Object.keys(part.styles).length > 0 ? { properties: part.styles } : {}),
            })),
          }
        : {}),
      variants: family.variants.slice(0, 30).map((variant, idx) => ({
        name: `Variant ${idx + 1}`,
        kind: idx === 0 ? ("base" as const) : ("variant" as const),
        ...(variant.parts[0]?.styles ? { properties: variant.parts[0].styles } : {}),
      })),
    };
  });

  const cssTokens = registries.tokens.slice(0, 600).map((tok) => ({
    name: truncate(tok.name, 120),
    authoredValue: truncate(tok.reference ? `var(${tok.reference})` : tok.value, 1_000),
    ...(tok.reference
      ? { resolvedValue: truncate(tok.value, 1_000), reference: `var(${tok.reference})` }
      : {}),
    category: "other" as const,
    scope: tok.theme ? "@theme" : ":root",
    isCustomProperty: true,
    resolutionStatus: tok.reference ? ("resolved" as const) : ("literal" as const),
  }));

  const guidelines = [
    ...(view.interpretation?.principles ?? []).map((text) => ({
      kind: "principle" as const,
      text: truncate(text, 4_000),
    })),
    ...(view.interpretation?.recommendations ?? []).map((text) => ({
      kind: "note" as const,
      text: truncate(text, 4_000),
    })),
  ].slice(0, 200);

  const overview: TemplateDesignDataV2["overview"] =
    view.interpretation?.essence ||
    view.interpretation?.overview ||
    view.interpretation?.identity ||
    view.appearance
      ? {
          ...(view.interpretation?.essence
            ? { summary: truncate(view.interpretation.essence, 4_000) }
            : {}),
          ...(view.interpretation?.identity
            ? { visualIdentity: truncate(view.interpretation.identity, 4_000) }
            : {}),
          ...(view.appearance ? { appearance: view.appearance } : {}),
        }
      : undefined;

  const candidate: TemplateDesignDataV2 = {
    schemaVersion: 2,
    ...(overview ? { overview } : {}),
    ...(colorEntries.length > 0
      ? {
          colors: {
            entries: colorEntries,
            groups: [...groupMap.entries()].map(([key, ids]) => ({
              key,
              label: key.charAt(0).toUpperCase() + key.slice(1),
              colorIds: ids,
            })),
          },
        }
      : {}),
    ...(fonts.length > 0 || scale.length > 0 ? { typography: { fonts, scale } } : {}),
    ...(spacingScale.length > 0 || view.spacingBaseUnit
      ? {
          spacing: {
            ...(view.spacingBaseUnit ? { baseUnit: `${view.spacingBaseUnit}px` } : {}),
            scale: spacingScale,
          },
        }
      : {}),
    ...(radii.length > 0 || borders.length > 0 ? { shapes: { radii, borders } } : {}),
    ...(surfaces.length > 0 || elevation.length > 0 ? { surfaces: { surfaces, elevation } } : {}),
    ...(components.length > 0 ? { components } : {}),
    ...(guidelines.length > 0 ? { guidelines } : {}),
    ...(cssTokens.length > 0
      ? { tokenDefinitions: { css: cssTokens, tailwindTheme: [], json: [] } }
      : {}),
    provenance: {
      origin: "extraction",
      ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
      ...(input.capturedAt ? { capturedAt: input.capturedAt } : {}),
      notes: "Adapted from validated Crawlsel canonical design language.",
    },
    source: {
      sha256: sourceSha,
      byteLength: input.sourceBytes.byteLength,
      encoding: "utf-8",
      lineCount,
      sectionCount: 0,
    },
    parsing: {
      parserVersion: `${DESIGN_MD_PARSER_VERSION}+canonical`,
      validatedAt: nowIso,
      validationState: colorEntries.length > 0 || scale.length > 0 ? "valid" : "partial",
      coverage: {
        recognizedCategories: [
          ...(colorEntries.length > 0 ? ["colors"] : []),
          ...(scale.length > 0 ? ["typography"] : []),
          ...(spacingScale.length > 0 ? ["spacing"] : []),
          ...(radii.length > 0 || borders.length > 0 ? ["shapes"] : []),
          ...(surfaces.length > 0 || elevation.length > 0 ? ["surfaces"] : []),
          ...(components.length > 0 ? ["components"] : []),
        ],
        unclassifiedSections: [],
      },
      warnings: [],
      conflicts: [],
      unresolvedReferences: [],
      circularReferences: [],
      sourceAssociations: [],
    },
  };

  return templateDesignDataV2Schema.parse(candidate);
}
