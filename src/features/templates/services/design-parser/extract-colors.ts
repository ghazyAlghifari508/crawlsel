import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { PARSER_LIMITS, truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import type { ParsedJsonToken } from "./json-tokens";
import type { ResolvedTokenResult } from "./resolve-references";
import type { ClassifiedSection } from "./section-classifier";
import { cleanCellValue, extractEmbeddedColors, findColumn, isReferenceToken } from "./table-utils";

type ColorEntry = NonNullable<TemplateDesignDataV2["colors"]>["entries"][number];
type ColorGroup = NonNullable<TemplateDesignDataV2["colors"]>["groups"];

function inferColorGroup(
  name: string,
  role: string | undefined,
  sectionTitle: string,
): string | undefined {
  const text = `${sectionTitle} ${role ?? ""} ${name}`.toLowerCase();
  if (/\b(?:surface|canvas|background|bg|overlay|elevated)\b/.test(text)) return "surface";
  if (/\b(?:text|foreground|fg|ink|copy|label|heading|body|muted)\b/.test(text)) return "text";
  if (/\b(?:border|outline|stroke|divider|separator|ring)\b/.test(text)) return "border";
  if (
    /\b(?:success|warning|error|danger|info|positive|negative|alert|status|semantic)\b/.test(text)
  ) {
    return "semantic";
  }
  if (/\b(?:brand|primary|secondary|accent|action|cta|interactive|link)\b/.test(text))
    return "brand";
  if (/\b(?:neutral|gray|grey|slate|zinc|stone|mono)\b/.test(text)) return "neutral";
  return undefined;
}

function buildNormalizedFields(authored: string, resolved: string | undefined) {
  const target = resolved ?? authored;
  const parsed = normalizeColor(target);
  if (!parsed) {
    return {
      previewLimited: true,
    };
  }
  // Preserve wide-gamut / non-sRGB authored values faithfully without opaque clipping.
  const previewLimited = !parsed.inSrgbGamut;
  return {
    normalizedValue: parsed.inSrgbGamut ? parsed.css : parsed.original,
    colorSpace: parsed.space,
    alpha: Number(parsed.a.toFixed(4)),
    hasAlpha: parsed.hasAlpha,
    inSrgbGamut: parsed.inSrgbGamut,
    previewLimited,
  };
}

export function extractColors(input: {
  sections: readonly ClassifiedSection[];
  cssDeclarations: readonly ParsedCssDeclaration[];
  cssResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  jsonTokens: readonly ParsedJsonToken[];
  jsonResolutions: ReadonlyMap<number, ResolvedTokenResult>;
  sourceAssociations: SourceAssociation[];
}): TemplateDesignDataV2["colors"] | undefined {
  const entries: ColorEntry[] = [];
  const usedIds = new Set<string>();
  const seenKey = new Set<string>();

  const pushColor = (
    candidate: Omit<ColorEntry, "id">,
    assoc: Omit<SourceAssociation, "entityKind" | "entityId">,
  ) => {
    if (entries.length >= PARSER_LIMITS.maxColors) return;
    // Deduplicate only exact same semantic name + authored value + tokenName.
    // Distinct semantic roles sharing one color value are intentionally preserved.
    const dedupKey = `${(candidate.tokenName ?? candidate.name).toLowerCase()}|${candidate.role?.toLowerCase() ?? ""}|${candidate.authoredValue.toLowerCase()}`;
    if (seenKey.has(dedupKey)) return;
    seenKey.add(dedupKey);
    const id = uniqueId("color", candidate.tokenName ?? candidate.name, usedIds);
    entries.push({ id, ...candidate });
    if (input.sourceAssociations.length < 1_000) {
      input.sourceAssociations.push({
        entityKind: "color",
        entityId: id,
        ...assoc,
      });
    }
  };

  // 1. Markdown color tables, lists, inline code, and context-gated prose.
  for (const { section, categories } of input.sections) {
    const isColorSection = categories.includes("colors");

    for (const table of section.tables) {
      const headerText = table.headers.join(" ").toLowerCase();
      const hasColorHeader = /\b(?:colou?r|hex|rgb|hsl|oklch|swatch|value|palette|token)\b/.test(
        headerText,
      );
      if (!isColorSection && !hasColorHeader) continue;

      const nameIdx = findColumn(table.headers, /^(?:name|color\s*name|label|swatch|semantic)/);
      const tokenIdx = findColumn(table.headers, /token|var|variable|css/);
      const valueIdx = findColumn(table.headers, /value|hex|rgb|hsl|oklch|code|colou?r$/);
      const roleIdx = findColumn(table.headers, /role|use|usage|purpose|description|notes?/);
      const groupIdx = findColumn(table.headers, /group|category|family/);

      table.rows.forEach((row, rowIndex) => {
        const valueCell = valueIdx >= 0 ? cleanCellValue(row.cells[valueIdx]) : "";
        const embedded = valueCell
          ? extractEmbeddedColors(valueCell, true)
          : row.cells.flatMap((cell) => extractEmbeddedColors(cell, isColorSection));
        const rawRef = valueCell && isReferenceToken(valueCell) ? valueCell : undefined;
        const firstColor = embedded[0];
        if (!firstColor && !rawRef) return;

        const authored = firstColor?.raw ?? valueCell;
        const rawToken = tokenIdx >= 0 ? cleanCellValue(row.cells[tokenIdx]) : "";
        const rawName = nameIdx >= 0 ? cleanCellValue(row.cells[nameIdx]) : "";
        const fallbackName = rawName || rawToken || cleanCellValue(row.cells[0]) || authored;
        const role = roleIdx >= 0 ? cleanCellValue(row.cells[roleIdx]) || undefined : undefined;
        const explicitGroup =
          groupIdx >= 0 ? cleanCellValue(row.cells[groupIdx]) || undefined : undefined;
        const inferredGroup = explicitGroup ?? inferColorGroup(fallbackName, role, section.title);
        const norm = buildNormalizedFields(authored, rawRef ? undefined : authored);

        pushColor(
          {
            ...(rawToken ? { tokenName: truncate(rawToken, 120) } : {}),
            name: truncate(fallbackName, 120),
            authoredValue: truncate(authored, 1_000),
            ...(rawRef ? { reference: truncate(rawRef, 1_000) } : {}),
            ...(role ? { role: truncate(role, 120) } : {}),
            ...(inferredGroup ? { group: truncate(inferredGroup, 120) } : {}),
            ...(role ? { usage: truncate(role, 4_000) } : {}),
            ...norm,
          },
          {
            heading: section.title || undefined,
            section: section.id,
            line: row.line,
            tableRow: rowIndex,
            originalName: truncate(rawToken || fallbackName, 200),
            originalValue: truncate(authored, 1_000),
          },
        );
      });
    }

    if (!isColorSection) continue;

    // Color lists & prose inside color-classified sections.
    const processTextItems = (items: { text: string; line: number }[]) => {
      for (const item of items) {
        const embedded = extractEmbeddedColors(item.text, true);
        if (embedded.length === 0) continue;
        // Parse "Name (#hex): usage" or "Name: #hex — usage" without hardcoding brands.
        for (const match of embedded) {
          const before = item.text
            .split(match.raw)[0]
            ?.replace(/[:—–\-(\s]+$/, "")
            .replace(/^\s*(?:color|token)?\s*[:-]?\s*/i, "")
            .trim();
          const after = item.text
            .split(match.raw)[1]
            ?.replace(/^[\s):—–\-,.;]+/, "")
            .trim();
          const tokenMatch = before?.match(/(--[a-z0-9-]+)$/i);
          const name = truncate(before || match.raw, 120);
          const usage = after ? truncate(after, 4_000) : undefined;
          const group = inferColorGroup(name, usage, section.title);
          pushColor(
            {
              ...(tokenMatch?.[1] ? { tokenName: tokenMatch[1] } : {}),
              name,
              authoredValue: truncate(match.raw, 1_000),
              ...(group ? { group } : {}),
              ...(usage ? { usage } : {}),
              ...buildNormalizedFields(match.raw, match.raw),
            },
            {
              heading: section.title || undefined,
              section: section.id,
              line: item.line,
              originalName: truncate(tokenMatch?.[1] ?? name, 200),
              originalValue: truncate(match.raw, 1_000),
            },
          );
        }
      }
    };

    for (const list of section.lists) {
      processTextItems(list.items);
      for (const item of list.items) processTextItems(item.children);
    }
    processTextItems(section.paragraphs);
  }

  // 2. CSS custom properties & Tailwind @theme declarations with color values.
  input.cssDeclarations.forEach((decl, index) => {
    if (!decl.isCustomProperty && decl.category !== "color") return;
    const resolution = input.cssResolutions.get(index);
    const resolvedVal = resolution?.resolvedValue;
    const isColor =
      decl.category === "color" || Boolean(normalizeColor(resolvedVal ?? decl.authoredValue));
    if (!isColor) return;
    // Skip ordinary non-custom component property declarations when already captured as custom tokens?
    // Keep custom properties & explicit color declarations with selector context.
    const labelName = decl.isCustomProperty
      ? decl.name.replace(/^--(?:color-|colour-)?/, "").replace(/-/g, " ")
      : `${decl.selector} ${decl.name}`;
    const hasRef = decl.references.length > 0;
    const group = inferColorGroup(decl.name, decl.selector, decl.heading);
    const norm = buildNormalizedFields(decl.authoredValue, resolvedVal);

    pushColor(
      {
        tokenName: decl.isCustomProperty ? decl.name : undefined,
        name: truncate(labelName || decl.name, 120),
        authoredValue: decl.authoredValue,
        ...(resolvedVal && resolvedVal !== decl.authoredValue
          ? { resolvedValue: resolvedVal }
          : {}),
        ...(hasRef ? { reference: decl.references[0]?.raw } : {}),
        ...(decl.selector && decl.selector !== ":root"
          ? { role: truncate(decl.selector, 120) }
          : {}),
        ...(group ? { group } : {}),
        ...norm,
        ...(resolution && resolution.status !== "literal" && resolution.status !== "resolved"
          ? { previewLimited: true }
          : {}),
      },
      {
        heading: decl.heading || undefined,
        line: decl.line,
        codeBlockIndex: decl.codeBlockIndex,
        originalName: decl.name,
        originalValue: decl.authoredValue,
      },
    );
  });

  // 3. Structured JSON design tokens.
  input.jsonTokens.forEach((tok, index) => {
    const resolution = input.jsonResolutions.get(index);
    const resolvedVal = resolution?.resolvedValue;
    if (tok.category !== "color" && !normalizeColor(resolvedVal ?? tok.authoredValue)) return;
    const norm = buildNormalizedFields(tok.authoredValue, resolvedVal);
    const group = inferColorGroup(tok.name, tok.description, tok.heading);
    pushColor(
      {
        tokenName: tok.name,
        name: truncate(tok.path.at(-1) ?? tok.name, 120),
        authoredValue: tok.authoredValue,
        ...(resolvedVal && resolvedVal !== tok.authoredValue ? { resolvedValue: resolvedVal } : {}),
        ...(tok.references[0] ? { reference: tok.references[0] } : {}),
        ...(group ? { group } : {}),
        ...(tok.description ? { usage: tok.description } : {}),
        ...norm,
      },
      {
        heading: tok.heading || undefined,
        line: tok.line,
        codeBlockIndex: tok.codeBlockIndex,
        originalName: tok.name,
        originalValue: tok.authoredValue,
      },
    );
  });

  if (entries.length === 0) return undefined;

  // Organize into groups only when entries actually carry a group label.
  const groupMap = new Map<string, string[]>();
  for (const entry of entries) {
    if (!entry.group) continue;
    const key = entry.group.toLowerCase();
    const bucket = groupMap.get(key) ?? [];
    bucket.push(entry.id);
    groupMap.set(key, bucket);
  }
  const groups: ColorGroup = [...groupMap.entries()].map(([key, colorIds]) => ({
    key,
    label: key.charAt(0).toUpperCase() + key.slice(1),
    colorIds,
  }));

  return {
    entries,
    ...(groups.length > 0 ? { groups } : {}),
  };
}
