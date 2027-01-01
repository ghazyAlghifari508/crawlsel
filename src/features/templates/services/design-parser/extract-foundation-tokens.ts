import { parsePx } from "~/features/scrape/utils/design/normalize-typography";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import type { ParsedJsonToken } from "./json-tokens";
import type { ResolvedTokenResult } from "./resolve-references";

import type { ClassifiedSection } from "./section-classifier";
import { isDimensionOrLength, isReferenceToken } from "./table-utils";

type SpacingEntry = NonNullable<TemplateDesignDataV2["spacing"]>["scale"][number];
type RadiusEntry = NonNullable<TemplateDesignDataV2["shapes"]>["radii"][number];
type BorderEntry = NonNullable<TemplateDesignDataV2["shapes"]>["borders"][number];
type SurfaceEntry = NonNullable<TemplateDesignDataV2["surfaces"]>["surfaces"][number];
type ElevationEntry = NonNullable<TemplateDesignDataV2["surfaces"]>["elevation"][number];
type LayoutEntry = NonNullable<TemplateDesignDataV2["layout"]>[number];

export function classifySurfaceRole(name: string, usage = ""): SurfaceEntry["role"] | undefined {
  const text = `${name} ${usage}`.toLowerCase();
  if (/\bcanvas\b|\bpage\s*background\b/.test(text)) return "canvas";
  if (/\boverlay\b|\bscrim\b|\bbackdrop\b/.test(text)) return "overlay";
  if (/\belevated\b|\braised\b|\bfloating\b|\bmodal\b/.test(text)) return "elevated";
  if (/\bnested\b|\binset\b|\bsubtle\b/.test(text)) return "nested";
  if (/\bboundary\b|\bdivider\b|\bborder\b/.test(text)) return "boundary";
  if (/\bsurface\b|\bcard\b|\bpanel\b|\bbackground\b/.test(text)) return "surface";
  return undefined;
}

export function appendFoundationListItems(input: {
  entry: ClassifiedSection;
  spacingScale: SpacingEntry[];
  componentSpacing: SpacingEntry[];
  radii: RadiusEntry[];
  surfaces: SurfaceEntry[];
  layout: LayoutEntry[];
  spacingIds: Set<string>;
  radiusIds: Set<string>;
  surfaceIds: Set<string>;
  recordAssoc: (
    entityKind: SourceAssociation["entityKind"],
    entityId: string,
    assoc: Omit<SourceAssociation, "entityKind" | "entityId">,
  ) => void;
}): void {
  const { section, categories } = input.entry;
  const isSpacing = categories.includes("spacing");
  const isShapes = categories.includes("shapes");
  const isSurfaces = categories.includes("surfaces");
  const isLayout = categories.includes("layout");
  const isComponent = categories.includes("components");
  const items = section.lists.flatMap((list) => list.items);

  for (const item of items) {
    const pair = item.text.match(/^([^:]{1,80}):\s*(.+)$/);
    if (!pair?.[1] || !pair[2]) continue;
    const rawName = pair[1].trim();
    const rest = pair[2].trim();
    const [rawValue, rawUsage] = rest.split(/\s+[—–-]\s+/, 2);
    const val = (rawValue ?? rest).trim();
    const usage = rawUsage?.trim();

    if (isSpacing && (isDimensionOrLength(val) || isReferenceToken(val))) {
      if (input.spacingScale.length + input.componentSpacing.length >= 400) continue;
      const isComp =
        isComponent ||
        /\b(?:button|card|input|cta|badge|modal|action)\b/i.test(`${rawName} ${usage ?? ""}`);
      const id = uniqueId("space", rawName, input.spacingIds);
      const token: SpacingEntry = {
        id,
        name: truncate(rawName, 120),
        authoredValue: truncate(val, 1_000),
        ...(isReferenceToken(val) ? { reference: truncate(val, 1_000) } : {}),
        ...(usage ? { usage: truncate(usage, 4_000) } : {}),
        ...(isComp ? { componentScope: truncate(usage ?? section.title ?? rawName, 120) } : {}),
      };
      if (isComp) input.componentSpacing.push(token);
      else input.spacingScale.push(token);
      input.recordAssoc("spacing", id, {
        heading: section.title || undefined,
        section: section.id,
        line: item.line,
        originalName: truncate(rawName, 200),
        originalValue: truncate(val, 1_000),
      });
    } else if (
      isShapes &&
      input.radii.length < 120 &&
      (isDimensionOrLength(val) || isReferenceToken(val))
    ) {
      const shape = classifyRadiusShape(val, `${rawName} ${usage ?? ""}`);
      const id = uniqueId("radius", rawName, input.radiusIds);
      input.radii.push({
        id,
        name: truncate(rawName, 120),
        authoredValue: truncate(val, 1_000),
        ...(shape ? { shape } : {}),
        ...(isReferenceToken(val) ? { reference: truncate(val, 1_000) } : {}),
        ...(usage ? { usage: truncate(usage, 4_000) } : {}),
      });
      input.recordAssoc("radius", id, {
        heading: section.title || undefined,
        section: section.id,
        line: item.line,
        originalName: truncate(rawName, 200),
        originalValue: truncate(val, 1_000),
      });
    } else if (
      isSurfaces &&
      input.surfaces.length < 80 &&
      /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklab|oklch|lab|lch|color)\(|var\()/i.test(val)
    ) {
      const role = classifySurfaceRole(rawName, usage);
      const id = uniqueId("surface", rawName, input.surfaceIds);
      input.surfaces.push({
        id,
        name: truncate(rawName, 120),
        ...(role ? { role } : {}),
        authoredValue: truncate(val, 1_000),
        ...(usage ? { usage: truncate(usage, 4_000) } : {}),
      });
      input.recordAssoc("surface", id, {
        heading: section.title || undefined,
        section: section.id,
        line: item.line,
        originalName: truncate(rawName, 200),
        originalValue: truncate(val, 1_000),
      });
    } else if (isLayout && input.layout.length < 100) {
      const isExample = /\b(?:example|homepage|landing page|this page|demo)\b/i.test(
        `${rawName} ${rest}`,
      );
      const kind: LayoutEntry["kind"] = /\bgrid|column\b/i.test(`${rawName} ${rest}`)
        ? "grid"
        : /\bnav\b/i.test(rawName)
          ? "navigation"
          : /\bcontainer|max-width|reading\b/i.test(`${rawName} ${rest}`)
            ? "container"
            : "rule";
      input.layout.push({
        name: truncate(rawName, 120),
        kind,
        scope: isExample ? "example" : "reusable",
        description: truncate(rest, 4_000),
      });
    }
  }
}

export function classifyRadiusShape(value: string, label: string): RadiusEntry["shape"] {
  const lower = `${value} ${label}`.toLowerCase();
  if (/\bcircle\b/.test(lower)) return "circle";
  if (/\bellipse\b/.test(lower)) return "ellipse";
  if (/\b(?:pill|full|fully rounded)\b/.test(lower) || value === "9999px" || value === "999px") {
    return "pill";
  }
  const px = parsePx(value);
  if (px === 0 || value.trim() === "0") return "square";
  if (/\bexact\b/.test(lower)) return "exact";
  return Number.isFinite(px) && px > 0 ? "rounded" : undefined;
}

export function appendFoundationCodeTokens(input: {
  cssDeclarations: readonly ParsedCssDeclaration[];
  cssResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  jsonTokens: readonly ParsedJsonToken[];
  jsonResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  spacingScale: SpacingEntry[];
  componentSpacing: SpacingEntry[];
  radii: RadiusEntry[];
  borders: BorderEntry[];
  elevation: ElevationEntry[];
  layout: LayoutEntry[];
  spacingIds: Set<string>;
  radiusIds: Set<string>;
  borderIds: Set<string>;
  elevationIds: Set<string>;
  recordAssoc: (
    entityKind: SourceAssociation["entityKind"],
    entityId: string,
    assoc: Omit<SourceAssociation, "entityKind" | "entityId">,
  ) => void;
}): void {
  const {
    spacingScale,
    componentSpacing,
    radii,
    borders,
    elevation,
    layout,
    spacingIds,
    radiusIds,
    borderIds,
    elevationIds,
    recordAssoc,
  } = input;

  input.cssDeclarations.forEach((decl, index) => {
    const resolved = input.cssResolutions.get(index)?.resolvedValue;
    const isScoped =
      !decl.isCustomProperty && decl.selector !== ":root" && decl.selector !== "@theme";

    if (decl.category === "spacing") {
      if (spacingScale.length + componentSpacing.length >= 400) return;
      const id = uniqueId(
        "space",
        decl.isCustomProperty ? decl.name : `${decl.selector}-${decl.name}`,
        spacingIds,
      );
      const entry: SpacingEntry = {
        id,
        name: truncate(decl.name, 120),
        property: decl.isCustomProperty ? undefined : decl.name,
        authoredValue: decl.authoredValue,
        ...(resolved && resolved !== decl.authoredValue ? { resolvedValue: resolved } : {}),
        ...(decl.references[0] ? { reference: decl.references[0].raw } : {}),
        ...(isScoped ? { componentScope: truncate(decl.selector, 120) } : {}),
      };
      if (isScoped) componentSpacing.push(entry);
      else spacingScale.push(entry);
      recordAssoc("spacing", id, {
        heading: decl.heading || undefined,
        line: decl.line,
        codeBlockIndex: decl.codeBlockIndex,
        originalName: decl.name,
        originalValue: decl.authoredValue,
      });
    } else if (decl.category === "radius" && radii.length < 120) {
      const target = resolved ?? decl.authoredValue;
      const shape = classifyRadiusShape(target, decl.name);
      const id = uniqueId("radius", decl.name, radiusIds);
      radii.push({
        id,
        name: truncate(decl.name, 120),
        authoredValue: decl.authoredValue,
        ...(resolved && resolved !== decl.authoredValue ? { resolvedValue: resolved } : {}),
        ...(shape ? { shape } : {}),
        ...(decl.references[0] ? { reference: decl.references[0].raw } : {}),
        ...(isScoped ? { componentScope: truncate(decl.selector, 120) } : {}),
      });
      recordAssoc("radius", id, {
        heading: decl.heading || undefined,
        line: decl.line,
        codeBlockIndex: decl.codeBlockIndex,
        originalName: decl.name,
        originalValue: decl.authoredValue,
      });
    } else if (decl.category === "border" && borders.length < 120) {
      const id = uniqueId("border", decl.name, borderIds);
      borders.push({
        id,
        name: truncate(decl.name, 120),
        authoredValue: decl.authoredValue,
        ...(isScoped ? { componentScope: truncate(decl.selector, 120) } : {}),
      });
    } else if (
      decl.category === "shadow" &&
      elevation.length < 60 &&
      decl.authoredValue.toLowerCase() !== "none"
    ) {
      const id = uniqueId("elev", decl.name, elevationIds);
      elevation.push({
        id,
        name: truncate(decl.name, 120),
        authoredValue: decl.authoredValue,
        ...(resolved && resolved !== decl.authoredValue ? { resolvedValue: resolved } : {}),
        ...(decl.references[0] ? { reference: decl.references[0].raw } : {}),
      });
      recordAssoc("elevation", id, {
        heading: decl.heading || undefined,
        line: decl.line,
        codeBlockIndex: decl.codeBlockIndex,
        originalName: decl.name,
        originalValue: decl.authoredValue,
      });
    } else if (decl.category === "layout" && decl.isCustomProperty && layout.length < 100) {
      layout.push({
        name: truncate(decl.name, 120),
        kind: /container|width/.test(decl.name)
          ? "container"
          : /grid/.test(decl.name)
            ? "grid"
            : "rule",
        value: resolved ?? decl.authoredValue,
        scope: "reusable",
      });
    }
  });

  input.jsonTokens.forEach((tok, index) => {
    const resolved = input.jsonResolutions.get(index)?.resolvedValue;
    if (tok.category === "spacing" && spacingScale.length < 200) {
      const id = uniqueId("space", tok.name, spacingIds);
      spacingScale.push({
        id,
        name: tok.name,
        authoredValue: tok.authoredValue,
        ...(resolved && resolved !== tok.authoredValue ? { resolvedValue: resolved } : {}),
        ...(tok.references[0] ? { reference: tok.references[0] } : {}),
        ...(tok.description ? { usage: tok.description } : {}),
      });
    } else if (tok.category === "radius" && radii.length < 120) {
      const shape = classifyRadiusShape(resolved ?? tok.authoredValue, tok.name);
      const id = uniqueId("radius", tok.name, radiusIds);
      radii.push({
        id,
        name: tok.name,
        authoredValue: tok.authoredValue,
        ...(resolved && resolved !== tok.authoredValue ? { resolvedValue: resolved } : {}),
        ...(shape ? { shape } : {}),
        ...(tok.references[0] ? { reference: tok.references[0] } : {}),
        ...(tok.description ? { usage: tok.description } : {}),
      });
    } else if (tok.category === "shadow" && elevation.length < 60) {
      const id = uniqueId("elev", tok.name, elevationIds);
      elevation.push({
        id,
        name: tok.name,
        authoredValue: tok.authoredValue,
        ...(resolved && resolved !== tok.authoredValue ? { resolvedValue: resolved } : {}),
        ...(tok.references[0] ? { reference: tok.references[0] } : {}),
        ...(tok.description ? { usage: tok.description } : {}),
      });
    }
  });
}
