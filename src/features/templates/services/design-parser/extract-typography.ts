import { primaryFontFamily } from "~/features/scrape/utils/design/normalize-typography";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import { appendCssTypographyScale } from "./extract-typography-css";
import type { ParsedJsonToken } from "./json-tokens";
import type { ResolvedTokenResult } from "./resolve-references";
import type { ClassifiedSection } from "./section-classifier";
import { cleanCellValue, findColumn } from "./table-utils";

type FontEntry = NonNullable<TemplateDesignDataV2["typography"]>["fonts"][number];
type ScaleEntry = NonNullable<TemplateDesignDataV2["typography"]>["scale"][number];

const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

function inferFontCategory(stack: string, hint = ""): string | undefined {
  const text = `${stack} ${hint}`.toLowerCase();
  if (/\b(?:mono|monospace|code|ui-monospace)\b/.test(text)) return "monospace";
  if (/\b(?:sans-serif|ui-sans-serif|grotesk|grotesque|humanist|neo-grotesk)\b/.test(text)) {
    return "sans-serif";
  }
  if (/\b(?:serif|ui-serif|roman|transitional|editorial)\b/.test(text)) return "serif";
  if (/\b(?:display|handwriting|script|cursive)\b/.test(text)) return "display";
  return undefined;
}

function splitStack(stack: string): { primary: string; fallbacks: string[] } {
  const parts = stack
    .split(",")
    .map((part) => part.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
  return { primary: parts[0] ?? "", fallbacks: parts.slice(1, 10) };
}

function splitPairCell(cell: string): [string | undefined, string | undefined] {
  if (!cell) return [undefined, undefined];
  const parts = cell
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  return [parts[0] || undefined, parts[1] || undefined];
}

export function extractTypography(input: {
  sections: readonly ClassifiedSection[];
  cssDeclarations: readonly ParsedCssDeclaration[];
  cssResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  jsonTokens: readonly ParsedJsonToken[];
  jsonResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  sourceAssociations: SourceAssociation[];
}): TemplateDesignDataV2["typography"] | undefined {
  const fonts: FontEntry[] = [];
  const scale: ScaleEntry[] = [];
  const fontIds = new Set<string>();
  const scaleIds = new Set<string>();
  const fontsByLower = new Map<string, FontEntry>();

  const registerFont = (
    rawStack: string,
    extra: {
      usage?: string;
      weights?: string[];
      category?: string;
      line?: number;
      heading?: string;
      section?: string;
    },
  ): string | undefined => {
    const cleaned = rawStack.trim();
    if (!cleaned || cleaned.length > 500) return undefined;
    const { primary, fallbacks } = splitStack(cleaned);
    const family = primary || primaryFontFamily(cleaned);
    if (!family || /^(?:inherit|initial|unset|revert|normal)$/i.test(family)) return undefined;
    const key = family.toLowerCase();
    const existing = fontsByLower.get(key);
    if (existing) {
      if (extra.weights) {
        const merged = new Set([...(existing.weights ?? []), ...extra.weights]);
        existing.weights = [...merged].slice(0, 20);
      }
      if (!existing.usage && extra.usage) existing.usage = truncate(extra.usage, 4_000);
      if (!existing.authoredStack && cleaned.includes(",")) {
        existing.authoredStack = truncate(cleaned, 1_000);
      }
      return existing.id;
    }
    if (fonts.length >= 40) return undefined;
    const id = uniqueId("font", family, fontIds);
    const category = extra.category ?? inferFontCategory(cleaned, extra.usage);
    const entry: FontEntry = {
      id,
      family: truncate(family, 120),
      authoredStack: truncate(cleaned, 1_000),
      ...(category ? { category } : {}),
      ...(extra.weights?.length ? { weights: [...new Set(extra.weights)].slice(0, 20) } : {}),
      ...(fallbacks.length > 0 ? { fallbacks } : {}),
      ...(extra.usage ? { usage: truncate(extra.usage, 4_000) } : {}),
    };
    fonts.push(entry);
    fontsByLower.set(key, entry);
    if (input.sourceAssociations.length < 1_000) {
      input.sourceAssociations.push({
        entityKind: "font",
        entityId: id,
        heading: extra.heading || undefined,
        section: extra.section,
        line: extra.line,
        originalName: truncate(family, 200),
        originalValue: truncate(cleaned, 1_000),
      });
    }
    return id;
  };

  const addScale = (
    entry: Omit<ScaleEntry, "id">,
    assoc: Omit<SourceAssociation, "entityKind" | "entityId">,
  ) => {
    if (scale.length >= 80) return;
    if (
      !entry.fontFamily &&
      !entry.fontSize &&
      !entry.fontWeight &&
      !entry.lineHeight &&
      !entry.letterSpacing
    ) {
      return;
    }
    const id = uniqueId("type", entry.name, scaleIds);
    scale.push({ id, ...entry });
    if (input.sourceAssociations.length < 1_000) {
      input.sourceAssociations.push({ entityKind: "type_scale", entityId: id, ...assoc });
    }
  };

  // 1. Typography tables & lists in typography-classified sections.
  for (const { section, categories } of input.sections) {
    const isTypo = categories.includes("typography");
    for (const table of section.tables) {
      const headerText = table.headers.join(" ").toLowerCase();
      const hasTypoHeader =
        /\b(?:typeface|font[- ]?family|font[- ]?size|line[- ]?height|tracking|weight)\b/.test(
          headerText,
        );
      if (!isTypo && !hasTypoHeader) continue;

      const styleIdx = findColumn(table.headers, /^(?:style|name|role|scale|level|element|token)/);
      const useIdx = findColumn(table.headers, /^(?:use|usage|purpose|description|notes?)/);
      const familyIdx = findColumn(
        table.headers,
        /family|typeface|font(?!\s*(?:size|weight|style|setting))/,
      );
      const sizeLineIdx = findColumn(table.headers, /size.*\/.*line|line.*\/.*size/);
      const weightStyleIdx = findColumn(table.headers, /weight.*\/.*style|style.*\/.*weight/);
      const trackTransformIdx = findColumn(
        table.headers,
        /(?:letter[- ]?spacing|tracking).*\/.*(?:transform|case)/,
      );
      const sizeIdx = sizeLineIdx >= 0 ? -1 : findColumn(table.headers, /size/);
      const weightIdx = weightStyleIdx >= 0 ? -1 : findColumn(table.headers, /weight/);
      const lineIdx = sizeLineIdx >= 0 ? -1 : findColumn(table.headers, /line[- ]?height|leading/);
      const trackIdx =
        trackTransformIdx >= 0 ? -1 : findColumn(table.headers, /letter[- ]?spacing|tracking/);
      const stylePropIdx = weightStyleIdx >= 0 ? -1 : findColumn(table.headers, /font[- ]?style/);
      const transformIdx =
        trackTransformIdx >= 0 ? -1 : findColumn(table.headers, /transform|case/);
      const featureIdx = findColumn(table.headers, /setting|feature/);

      table.rows.forEach((row, rowIndex) => {
        const name =
          (styleIdx >= 0 ? cleanCellValue(row.cells[styleIdx]) : cleanCellValue(row.cells[0])) ||
          "";
        if (!name) return;
        const family =
          familyIdx >= 0 ? cleanCellValue(row.cells[familyIdx]) || undefined : undefined;
        const usage = useIdx >= 0 ? cleanCellValue(row.cells[useIdx]) || undefined : undefined;

        const [fontSize, pairedLine] =
          sizeLineIdx >= 0
            ? splitPairCell(cleanCellValue(row.cells[sizeLineIdx]))
            : [
                sizeIdx >= 0 ? cleanCellValue(row.cells[sizeIdx]) || undefined : undefined,
                undefined,
              ];
        const lineHeight =
          lineIdx >= 0 ? cleanCellValue(row.cells[lineIdx]) || undefined : pairedLine;
        const [fontWeight, pairedStyle] =
          weightStyleIdx >= 0
            ? splitPairCell(cleanCellValue(row.cells[weightStyleIdx]))
            : [
                weightIdx >= 0 ? cleanCellValue(row.cells[weightIdx]) || undefined : undefined,
                undefined,
              ];
        const fontStyle =
          stylePropIdx >= 0 ? cleanCellValue(row.cells[stylePropIdx]) || undefined : pairedStyle;
        const [letterSpacing, pairedTransform] =
          trackTransformIdx >= 0
            ? splitPairCell(cleanCellValue(row.cells[trackTransformIdx]))
            : [
                trackIdx >= 0 ? cleanCellValue(row.cells[trackIdx]) || undefined : undefined,
                undefined,
              ];
        const textTransform =
          transformIdx >= 0
            ? cleanCellValue(row.cells[transformIdx]) || undefined
            : pairedTransform;
        const fontFeatureSettings =
          featureIdx >= 0 ? cleanCellValue(row.cells[featureIdx]) || undefined : undefined;

        const fontFamilyRef = family
          ? registerFont(family, {
              usage,
              weights: fontWeight ? [fontWeight] : undefined,
              line: row.line,
              heading: section.title,
              section: section.id,
            })
          : undefined;

        addScale(
          {
            name: truncate(name, 120),
            ...(usage ? { role: truncate(usage, 120), usage: truncate(usage, 4_000) } : {}),
            ...(family ? { fontFamily: truncate(family, 120) } : {}),
            ...(fontFamilyRef ? { fontFamilyRef } : {}),
            ...(fontSize ? { fontSize: truncate(fontSize, 120) } : {}),
            ...(fontWeight ? { fontWeight: truncate(fontWeight, 60) } : {}),
            ...(lineHeight ? { lineHeight: truncate(lineHeight, 120) } : {}),
            ...(letterSpacing ? { letterSpacing: truncate(letterSpacing, 120) } : {}),
            ...(fontStyle ? { fontStyle: truncate(fontStyle, 60) } : {}),
            ...(textTransform ? { textTransform: truncate(textTransform, 60) } : {}),
            ...(fontFeatureSettings
              ? { fontFeatureSettings: truncate(fontFeatureSettings, 200) }
              : {}),
          },
          {
            heading: section.title || undefined,
            section: section.id,
            line: row.line,
            tableRow: rowIndex,
            originalName: truncate(name, 200),
            originalValue: truncate(
              [family, fontSize, fontWeight, lineHeight].filter(Boolean).join(" / "),
              1_000,
            ),
          },
        );
      });
    }

    if (!isTypo) continue;

    // Extract font families stated in lists/prose inside typography sections.
    const lines = [
      ...section.paragraphs.map((p) => ({ text: p.text, line: p.line })),
      ...section.lists.flatMap((l) => l.items.map((i) => ({ text: i.text, line: i.line }))),
    ];
    for (const item of lines) {
      const explicitFamily = item.text.match(
        /\b(?:font(?:-family)?|typeface|primary font|display font|body font|mono(?:space)? font)\s*[:-]\s*([^.;\n]+)/i,
      );
      if (explicitFamily?.[1]) {
        const weightMatches = [...item.text.matchAll(/\b([1-9]00)\b/g)]
          .map((m) => m[1] ?? "")
          .filter(Boolean);
        const cleaned = explicitFamily[1].replace(/\(.*?\)/g, "").trim();
        if (cleaned && !GENERIC_FAMILIES.has(cleaned.toLowerCase())) {
          registerFont(cleaned, {
            usage: item.text,
            weights: weightMatches.length > 0 ? weightMatches : undefined,
            line: item.line,
            heading: section.title,
            section: section.id,
          });
        }
      }
      const scaleMatch = item.text.match(
        /^([^:]+):\s*(\d+(?:\.\d+)?(?:px|rem|em|pt))\s*(?:\/\s*(\d+(?:\.\d+)?(?:px|rem|em|%|\b)))?/i,
      );
      if (scaleMatch?.[1] && scaleMatch[2] && scaleMatch[1].trim().length <= 60) {
        addScale(
          {
            name: truncate(scaleMatch[1].trim(), 120),
            fontSize: scaleMatch[2],
            ...(scaleMatch[3] ? { lineHeight: scaleMatch[3] } : {}),
          },
          {
            heading: section.title || undefined,
            section: section.id,
            line: item.line,
            originalName: truncate(scaleMatch[1].trim(), 200),
            originalValue: truncate(item.text, 1_000),
          },
        );
      }
    }
  }

  // 2. CSS custom properties (--font-*, --text-*, --leading-*, --tracking-*, etc.) and rules.
  input.cssDeclarations.forEach((decl, index) => {
    const resolved = input.cssResolutions.get(index)?.resolvedValue ?? decl.authoredValue;
    if (
      decl.name === "font-family" ||
      /^--font-(?!weight-|size-|style-|feature-)/.test(decl.name)
    ) {
      registerFont(resolved, {
        usage: decl.isCustomProperty ? decl.name : decl.selector,
        line: decl.line,
        heading: decl.heading,
      });
    }
  });
  const existingScaleNames = new Set(scale.map((s) => s.name.toLowerCase()));
  appendCssTypographyScale({
    cssDeclarations: input.cssDeclarations,
    cssResolutions: input.cssResolutions,
    registerFont,
    addScale,
    existingScaleNames,
  });

  // 3. JSON composite typography tokens.
  input.jsonTokens.forEach((tok, index) => {
    const resolved = input.jsonResolutions.get(index)?.resolvedValue ?? tok.authoredValue;
    if (tok.category !== "typography") return;
    if (tok.compositeFields) {
      const f = tok.compositeFields;
      const fontFamilyRef = f.fontFamily
        ? registerFont(f.fontFamily, {
            usage: tok.description,
            weights: f.fontWeight ? [f.fontWeight] : undefined,
            line: tok.line,
            heading: tok.heading,
          })
        : undefined;
      addScale(
        {
          name: truncate(tok.path.at(-1) ?? tok.name, 120),
          ...(f.fontFamily ? { fontFamily: truncate(f.fontFamily, 120) } : {}),
          ...(fontFamilyRef ? { fontFamilyRef } : {}),
          ...(f.fontSize ? { fontSize: truncate(f.fontSize, 120) } : {}),
          ...(f.fontWeight ? { fontWeight: truncate(f.fontWeight, 60) } : {}),
          ...(f.lineHeight ? { lineHeight: truncate(f.lineHeight, 120) } : {}),
          ...(f.letterSpacing ? { letterSpacing: truncate(f.letterSpacing, 120) } : {}),
          ...(f.fontStyle ? { fontStyle: truncate(f.fontStyle, 60) } : {}),
          ...(tok.description ? { usage: tok.description } : {}),
        },
        {
          heading: tok.heading || undefined,
          line: tok.line,
          codeBlockIndex: tok.codeBlockIndex,
          originalName: tok.name,
          originalValue: tok.authoredValue,
        },
      );
    } else if (/font[-_]?family/i.test(tok.name) || tok.type === "fontFamily") {
      registerFont(resolved, {
        usage: tok.description,
        line: tok.line,
        heading: tok.heading,
      });
    }
  });

  if (fonts.length === 0 && scale.length === 0) return undefined;
  return { fonts, scale };
}
