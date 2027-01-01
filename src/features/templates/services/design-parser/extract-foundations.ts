import { radiusShape } from "~/features/scrape/utils/design/radius-geometry";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import { appendFoundationCodeTokens, classifyRadiusShape } from "./extract-foundation-tokens";
import type { ParsedJsonToken } from "./json-tokens";
import type { ResolvedTokenResult } from "./resolve-references";
import type { ClassifiedSection } from "./section-classifier";
import { cleanCellValue, findColumn, isDimensionOrLength, isReferenceToken } from "./table-utils";

type SpacingEntry = NonNullable<TemplateDesignDataV2["spacing"]>["scale"][number];
type RadiusEntry = NonNullable<TemplateDesignDataV2["shapes"]>["radii"][number];
type BorderEntry = NonNullable<TemplateDesignDataV2["shapes"]>["borders"][number];
type SurfaceEntry = NonNullable<TemplateDesignDataV2["surfaces"]>["surfaces"][number];
type ElevationEntry = NonNullable<TemplateDesignDataV2["surfaces"]>["elevation"][number];
type LayoutEntry = NonNullable<TemplateDesignDataV2["layout"]>[number];

function classifySurfaceRole(name: string, usage = ""): SurfaceEntry["role"] | undefined {
  const text = `${name} ${usage}`.toLowerCase();
  if (/\bcanvas\b|\bpage\s*background\b/.test(text)) return "canvas";
  if (/\boverlay\b|\bscrim\b|\bbackdrop\b/.test(text)) return "overlay";
  if (/\belevated\b|\braised\b|\bfloating\b|\bmodal\b/.test(text)) return "elevated";
  if (/\bnested\b|\binset\b|\bsubtle\b/.test(text)) return "nested";
  if (/\bboundary\b|\bdivider\b|\bborder\b/.test(text)) return "boundary";
  if (/\bsurface\b|\bcard\b|\bpanel\b|\bbackground\b/.test(text)) return "surface";
  return undefined;
}

export function extractFoundations(input: {
  sections: readonly ClassifiedSection[];
  cssDeclarations: readonly ParsedCssDeclaration[];
  cssResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  jsonTokens: readonly ParsedJsonToken[];
  jsonResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  sourceAssociations: SourceAssociation[];
}): Pick<TemplateDesignDataV2, "spacing" | "shapes" | "surfaces" | "layout"> {
  const spacingScale: SpacingEntry[] = [];
  const componentSpacing: SpacingEntry[] = [];
  const radii: RadiusEntry[] = [];
  const borders: BorderEntry[] = [];
  const surfaces: SurfaceEntry[] = [];
  const elevation: ElevationEntry[] = [];
  const layout: LayoutEntry[] = [];
  let baseUnit: string | undefined;

  const spacingIds = new Set<string>();
  const radiusIds = new Set<string>();
  const borderIds = new Set<string>();
  const surfaceIds = new Set<string>();
  const elevationIds = new Set<string>();

  const recordAssoc = (
    entityKind: SourceAssociation["entityKind"],
    entityId: string,
    assoc: Omit<SourceAssociation, "entityKind" | "entityId">,
  ) => {
    if (input.sourceAssociations.length < 1_000) {
      input.sourceAssociations.push({ entityKind, entityId, ...assoc });
    }
  };

  for (const { section, categories } of input.sections) {
    const isSpacing = categories.includes("spacing");
    const isShapes = categories.includes("shapes");
    const isSurfaces = categories.includes("surfaces");
    const isLayout = categories.includes("layout");
    const isComponent = categories.includes("components");

    if (isSpacing && !baseUnit) {
      for (const p of section.paragraphs) {
        const match = p.text.match(
          /\bbase(?:\s+spacing)?\s+unit\s*(?:of|is|:|=)?\s*(\d+(?:\.\d+)?(?:px|rem|em))\b/i,
        );
        if (match?.[1]) {
          baseUnit = match[1];
          break;
        }
      }
    }

    for (const table of section.tables) {
      const header = table.headers.join(" ").toLowerCase();
      if (isSpacing || /\b(?:spacing|padding|margin|gap)\b/.test(header)) {
        const nameIdx = findColumn(table.headers, /^(?:name|token|step|label|use|purpose)/);
        const propIdx = findColumn(table.headers, /property/);
        const valIdx = findColumn(table.headers, /value|size|length/);
        const useIdx = findColumn(table.headers, /use|usage|purpose|description|role/);
        table.rows.forEach((row, rowIndex) => {
          const val =
            valIdx >= 0 ? cleanCellValue(row.cells[valIdx]) : cleanCellValue(row.cells[1]);
          if (
            !val ||
            (!isDimensionOrLength(val) && !isReferenceToken(val) && !/\d+(?:px|rem|em)/.test(val))
          ) {
            return;
          }
          const prop = propIdx >= 0 ? cleanCellValue(row.cells[propIdx]) || undefined : undefined;
          const name = (nameIdx >= 0 ? cleanCellValue(row.cells[nameIdx]) : prop || val) || val;
          const use = useIdx >= 0 ? cleanCellValue(row.cells[useIdx]) || undefined : undefined;
          const isComp =
            isComponent ||
            /\b(?:button|card|input|cta|badge|modal|action)\b/i.test(`${name} ${use ?? ""}`);
          const id = uniqueId("space", name, spacingIds);
          const entry: SpacingEntry = {
            id,
            name: truncate(name, 120),
            ...(prop ? { property: truncate(prop, 120) } : {}),
            authoredValue: truncate(val, 1_000),
            ...(isReferenceToken(val) ? { reference: truncate(val, 1_000) } : {}),
            ...(use ? { usage: truncate(use, 4_000) } : {}),
            ...(isComp ? { componentScope: truncate(use ?? section.title ?? name, 120) } : {}),
          };
          if (isComp) componentSpacing.push(entry);
          else if (spacingScale.length < 200) spacingScale.push(entry);
          recordAssoc("spacing", id, {
            heading: section.title || undefined,
            section: section.id,
            line: row.line,
            tableRow: rowIndex,
            originalName: truncate(name, 200),
            originalValue: truncate(val, 1_000),
          });
        });
      }

      if (isShapes || /\b(?:radius|radii|corner|shape|border)\b/.test(header)) {
        const isBorderTable = /\bwidth\b/.test(header) && /\bstyle\b/.test(header);
        if (isBorderTable) {
          const wIdx = findColumn(table.headers, /width/);
          const sIdx = findColumn(table.headers, /style/);
          const cIdx = findColumn(table.headers, /colou?r/);
          const uIdx = findColumn(table.headers, /use|usage|purpose|role|name/);
          table.rows.forEach((row, rowIndex) => {
            const width = wIdx >= 0 ? cleanCellValue(row.cells[wIdx]) || undefined : undefined;
            const style = sIdx >= 0 ? cleanCellValue(row.cells[sIdx]) || undefined : undefined;
            const color = cIdx >= 0 ? cleanCellValue(row.cells[cIdx]) || undefined : undefined;
            if (!width && !style && !color) return;
            const use = uIdx >= 0 ? cleanCellValue(row.cells[uIdx]) || undefined : undefined;
            const name = use || [width, style, color].filter(Boolean).join(" ") || "border";
            const id = uniqueId("border", name, borderIds);
            borders.push({
              id,
              name: truncate(name, 120),
              ...(width ? { width: truncate(width, 120) } : {}),
              ...(style ? { style: truncate(style, 60) } : {}),
              ...(color ? { color: truncate(color, 120) } : {}),
              authoredValue: truncate([width, style, color].filter(Boolean).join(" "), 1_000),
              ...(use ? { usage: truncate(use, 4_000) } : {}),
            });
            recordAssoc("border", id, {
              heading: section.title || undefined,
              section: section.id,
              line: row.line,
              tableRow: rowIndex,
              originalValue: truncate([width, style, color].filter(Boolean).join(" "), 1_000),
            });
          });
        } else if (/\bradius|radii|corner|shape\b/.test(header)) {
          const valIdx = findColumn(table.headers, /radius|value|length/);
          const shapeIdx = findColumn(table.headers, /shape|kind/);
          const dimIdx = findColumn(table.headers, /dimension|size/);
          const uIdx = findColumn(table.headers, /use|usage|purpose|role|name|token|context/);
          table.rows.forEach((row, rowIndex) => {
            const val =
              valIdx >= 0 ? cleanCellValue(row.cells[valIdx]) : cleanCellValue(row.cells[0]);
            if (!val) return;
            const label = uIdx >= 0 ? cleanCellValue(row.cells[uIdx]) : val;
            const shapeHint = shapeIdx >= 0 ? cleanCellValue(row.cells[shapeIdx]) : "";
            const dimMatch =
              dimIdx >= 0
                ? cleanCellValue(row.cells[dimIdx]).match(
                    /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i,
                  )
                : null;
            const geomShape =
              dimMatch?.[1] && dimMatch?.[2]
                ? radiusShape(val, Number(dimMatch[1]), Number(dimMatch[2]))
                : undefined;
            const shape =
              geomShape && geomShape !== "exact"
                ? geomShape
                : classifyRadiusShape(val, `${shapeHint} ${label}`);
            const id = uniqueId("radius", label || val, radiusIds);
            radii.push({
              id,
              name: truncate(label || val, 120),
              authoredValue: truncate(val, 1_000),
              ...(shape ? { shape } : {}),
              ...(label ? { usage: truncate(label, 4_000) } : {}),
            });
            recordAssoc("radius", id, {
              heading: section.title || undefined,
              section: section.id,
              line: row.line,
              tableRow: rowIndex,
              originalName: truncate(label || val, 200),
              originalValue: truncate(val, 1_000),
            });
          });
        }
      }

      if (isSurfaces || /\b(?:surface|elevation|shadow)\b/.test(header)) {
        const shadowIdx = findColumn(table.headers, /shadow|elevation/);
        const surfaceIdx = findColumn(table.headers, /surface|level|purpose|role|name/);
        const colorIdx = findColumn(table.headers, /colou?r|value/);
        const useIdx = findColumn(table.headers, /use|usage|purpose|note|description/);
        if (shadowIdx >= 0) {
          table.rows.forEach((row, rowIndex) => {
            const val = cleanCellValue(row.cells[shadowIdx]);
            if (!val || val.toLowerCase() === "none") return;
            const use = useIdx >= 0 ? cleanCellValue(row.cells[useIdx]) || undefined : undefined;
            const name =
              (surfaceIdx >= 0 && surfaceIdx !== shadowIdx
                ? cleanCellValue(row.cells[surfaceIdx])
                : use) || "shadow";
            const id = uniqueId("elev", name, elevationIds);
            elevation.push({
              id,
              name: truncate(name, 120),
              authoredValue: truncate(val, 1_000),
              ...(use ? { usage: truncate(use, 4_000) } : {}),
            });
            recordAssoc("elevation", id, {
              heading: section.title || undefined,
              section: section.id,
              line: row.line,
              tableRow: rowIndex,
              originalValue: truncate(val, 1_000),
            });
          });
        } else if (surfaceIdx >= 0 && colorIdx >= 0) {
          table.rows.forEach((row, rowIndex) => {
            const name = cleanCellValue(row.cells[surfaceIdx]);
            const val = cleanCellValue(row.cells[colorIdx]);
            if (!name || !val) return;
            const use = useIdx >= 0 ? cleanCellValue(row.cells[useIdx]) || undefined : undefined;
            const role = classifySurfaceRole(name, use);
            const id = uniqueId("surface", name, surfaceIds);
            surfaces.push({
              id,
              name: truncate(name, 120),
              ...(role ? { role } : {}),
              authoredValue: truncate(val, 1_000),
              ...(use ? { usage: truncate(use, 4_000) } : {}),
            });
            recordAssoc("surface", id, {
              heading: section.title || undefined,
              section: section.id,
              line: row.line,
              tableRow: rowIndex,
              originalValue: truncate(val, 1_000),
            });
          });
        }
      }

      if (isLayout && layout.length < 100) {
        const regIdx = findColumn(table.headers, /region|name|area|container|rule/);
        const arrIdx = findColumn(table.headers, /arrangement|constraint|spec|value|rule|behavior/);
        table.rows.forEach((row) => {
          if (layout.length >= 100) return;
          const name =
            regIdx >= 0 ? cleanCellValue(row.cells[regIdx]) : cleanCellValue(row.cells[0]);
          const desc =
            arrIdx >= 0 ? cleanCellValue(row.cells[arrIdx]) : row.cells.slice(1).join(" · ");
          if (!name && !desc) return;
          const isExample = /\b(?:example|homepage|landing page|this page|demo)\b/i.test(
            `${name} ${desc}`,
          );
          const kind: LayoutEntry["kind"] = /\bgrid|column\b/i.test(`${name} ${desc}`)
            ? "grid"
            : /\bnav\b/i.test(name)
              ? "navigation"
              : /\bcontainer|max-width|reading\b/i.test(`${name} ${desc}`)
                ? "container"
                : /\balign\b/i.test(desc)
                  ? "alignment"
                  : "rule";
          layout.push({
            name: truncate(name || kind, 120),
            kind,
            scope: isExample ? "example" : "reusable",
            ...(desc ? { description: truncate(desc, 4_000) } : {}),
          });
        });
      }
    }

    if (isShapes) {
      for (const p of section.paragraphs) {
        const m = p.text.match(
          /\b(?:corner|border)[- ]?radius\s*(?:of|is|:|=)?\s*(\d+(?:\.\d+)?(?:px|rem|em|%))/i,
        );
        if (m?.[1] && radii.length < 120) {
          const shape = classifyRadiusShape(m[1], p.text);
          const id = uniqueId("radius", "default", radiusIds);
          radii.push({ id, name: "Default", authoredValue: m[1], ...(shape ? { shape } : {}) });
        }
      }
    }
  }

  appendFoundationCodeTokens({
    cssDeclarations: input.cssDeclarations,
    cssResolutions: input.cssResolutions,
    jsonTokens: input.jsonTokens,
    jsonResolutions: input.jsonResolutions,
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
  });

  return {
    ...(spacingScale.length > 0 || componentSpacing.length > 0 || baseUnit
      ? {
          spacing: {
            ...(baseUnit ? { baseUnit } : {}),
            scale: spacingScale,
            ...(componentSpacing.length > 0 ? { componentProperties: componentSpacing } : {}),
          },
        }
      : {}),
    ...(radii.length > 0 || borders.length > 0 ? { shapes: { radii, borders } } : {}),
    ...(surfaces.length > 0 || elevation.length > 0 ? { surfaces: { surfaces, elevation } } : {}),
    ...(layout.length > 0 ? { layout } : {}),
  };
}
