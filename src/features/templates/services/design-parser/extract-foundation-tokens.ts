import { parsePx } from "~/features/scrape/utils/design/normalize-typography";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import type { ParsedJsonToken } from "./json-tokens";
import type { ResolvedTokenResult } from "./resolve-references";

type SpacingEntry = NonNullable<TemplateDesignDataV2["spacing"]>["scale"][number];
type RadiusEntry = NonNullable<TemplateDesignDataV2["shapes"]>["radii"][number];
type BorderEntry = NonNullable<TemplateDesignDataV2["shapes"]>["borders"][number];
type ElevationEntry = NonNullable<TemplateDesignDataV2["surfaces"]>["elevation"][number];
type LayoutEntry = NonNullable<TemplateDesignDataV2["layout"]>[number];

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
