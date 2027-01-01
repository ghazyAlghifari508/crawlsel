import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import {
  type TemplateDesignDataV2,
  templateDesignDataV2Schema,
} from "~/features/templates/types/design-data-v2";
import type { SourceAssociation } from "~/features/templates/types/design-review";
import { detectConflicts } from "./conflicts";
import {
  addWarning,
  createParseBudget,
  DESIGN_MD_PARSER_VERSION,
  isWithinBudget,
  truncate,
} from "./constants";
import { parseCssBlocks } from "./css-tokens";
import { extractColors } from "./extract-colors";
import { extractComponents } from "./extract-components";
import { extractFoundations } from "./extract-foundations";
import { extractGuidance } from "./extract-guidance";
import { extractTypography } from "./extract-typography";
import { parseJsonTokenBlocks } from "./json-tokens";
import { parseMarkdownAst } from "./markdown-ast";
import {
  hasTokenReference,
  type ResolvableToken,
  type ResolvedTokenResult,
  resolveTokenReferences,
} from "./resolve-references";
import { classifySections } from "./section-classifier";
import { validateMarkdownInput } from "./validate-input";

export interface ParseDesignMdOptions {
  contentType?: string;
  origin?: "authored" | "parsed" | "extraction";
  now?: () => Date;
}

export interface ParseDesignMdResult {
  data: TemplateDesignDataV2;
  validationState: "valid" | "partial" | "failed";
  sourceSha256: string;
}

type TokenDef = NonNullable<TemplateDesignDataV2["tokenDefinitions"]>["css"][number];

/**
 * Resolves any Markdown-table/list token entries containing `var()`, `{alias}`,
 * or `#/pointer` references against the unified cross-source definitions graph.
 */
function resolveExtractedReferences(
  definitions: ReadonlyMap<string, readonly string[]>,
  colors: TemplateDesignDataV2["colors"],
  foundations: Pick<TemplateDesignDataV2, "spacing" | "shapes" | "surfaces">,
  budget: ReturnType<typeof createParseBudget>,
): void {
  const candidates: {
    kind: "color" | "spacing" | "radius" | "elevation";
    index: number;
    token: ResolvableToken;
  }[] = [];

  colors?.entries.forEach((entry, index) => {
    if (!entry.resolvedValue && hasTokenReference(entry.reference ?? entry.authoredValue)) {
      candidates.push({
        kind: "color",
        index,
        token: {
          name: entry.tokenName ?? entry.name,
          authoredValue: entry.reference ?? entry.authoredValue,
          registerDefinition: false,
        },
      });
    }
  });
  foundations.spacing?.scale.forEach((entry, index) => {
    if (!entry.resolvedValue && hasTokenReference(entry.reference ?? entry.authoredValue)) {
      candidates.push({
        kind: "spacing",
        index,
        token: {
          name: entry.name,
          authoredValue: entry.reference ?? entry.authoredValue,
          registerDefinition: false,
        },
      });
    }
  });
  foundations.shapes?.radii.forEach((entry, index) => {
    if (!entry.resolvedValue && hasTokenReference(entry.reference ?? entry.authoredValue)) {
      candidates.push({
        kind: "radius",
        index,
        token: {
          name: entry.name,
          authoredValue: entry.reference ?? entry.authoredValue,
          registerDefinition: false,
        },
      });
    }
  });
  foundations.surfaces?.elevation.forEach((entry, index) => {
    if (!entry.resolvedValue && hasTokenReference(entry.reference ?? entry.authoredValue)) {
      candidates.push({
        kind: "elevation",
        index,
        token: {
          name: entry.name,
          authoredValue: entry.reference ?? entry.authoredValue,
          registerDefinition: false,
        },
      });
    }
  });

  if (candidates.length === 0) return;
  const resolved = resolveTokenReferences(
    candidates.map((c) => c.token),
    { extraDefinitions: definitions, budget },
  );
  candidates.forEach((item, idx) => {
    const out = resolved.results.get(idx);
    if (!out?.resolvedValue || out.status !== "resolved") return;
    if (item.kind === "color" && colors?.entries[item.index]) {
      const target = colors.entries[item.index];
      if (!target) return;
      target.resolvedValue = out.resolvedValue;
      const parsed = normalizeColor(out.resolvedValue);
      if (parsed) {
        target.normalizedValue = parsed.inSrgbGamut ? parsed.css : parsed.original;
        target.colorSpace = parsed.space;
        target.alpha = Number(parsed.a.toFixed(4));
        target.hasAlpha = parsed.hasAlpha;
        target.inSrgbGamut = parsed.inSrgbGamut;
        target.previewLimited = !parsed.inSrgbGamut;
      }
    } else if (item.kind === "spacing" && foundations.spacing?.scale[item.index]) {
      const target = foundations.spacing.scale[item.index];
      if (target) target.resolvedValue = out.resolvedValue;
    } else if (item.kind === "radius" && foundations.shapes?.radii[item.index]) {
      const target = foundations.shapes.radii[item.index];
      if (target) target.resolvedValue = out.resolvedValue;
    } else if (item.kind === "elevation" && foundations.surfaces?.elevation[item.index]) {
      const target = foundations.surfaces.elevation[item.index];
      if (target) target.resolvedValue = out.resolvedValue;
    }
  });
}

/**
 * Deterministic, zero-AI, zero-network DESIGN.md parser.
 * Accepts arbitrary Markdown design systems while preserving the source hash
 * and separating internal diagnostics/source associations from public data.
 */
export function parseTemplateDesignMarkdown(
  body: Uint8Array,
  options: ParseDesignMdOptions = {},
): ParseDesignMdResult {
  const budget = createParseBudget();
  const input = validateMarkdownInput({ body, contentType: options.contentType });
  const nowIso = (options.now?.() ?? new Date()).toISOString();
  const ast = parseMarkdownAst(input.text, budget);
  const classified = classifySections(ast.sections);

  const warnings: string[] = [...ast.warnings];
  const sourceAssociations: SourceAssociation[] = [];
  const allCodeBlocks = classified.flatMap(({ section }) =>
    section.codeBlocks.map((block) => ({ block, heading: section.title })),
  );

  const cssResult = isWithinBudget(budget)
    ? parseCssBlocks(allCodeBlocks)
    : { declarations: [], warnings: ["Processing budget exceeded before CSS extraction."] };
  const jsonResult = isWithinBudget(budget)
    ? parseJsonTokenBlocks(allCodeBlocks)
    : { tokens: [], warnings: ["Processing budget exceeded before JSON extraction."] };
  for (const w of cssResult.warnings) addWarning(warnings, w);
  for (const w of jsonResult.warnings) addWarning(warnings, w);

  // Unified cross-source reference graph: CSS custom properties + JSON tokens
  // register as definitions; non-custom CSS declarations consume them too.
  const unifiedInputs: ResolvableToken[] = [
    ...cssResult.declarations.map((d) => ({
      name: d.name,
      authoredValue: d.authoredValue,
      reference: d.references[0]?.raw,
      registerDefinition: d.isCustomProperty,
    })),
    ...jsonResult.tokens.map((t) => ({
      name: t.name,
      authoredValue: t.authoredValue,
      reference: t.references[0],
      registerDefinition: true,
    })),
  ];
  const unifiedRes = isWithinBudget(budget)
    ? resolveTokenReferences(unifiedInputs, { budget })
    : {
        results: new Map<number, ResolvedTokenResult>(),
        definitions: new Map<string, string[]>(),
        unresolvedReferences: [],
        circularReferences: [],
      };

  const cssResolutionByDecl = new Map<number, ResolvedTokenResult>();
  cssResult.declarations.forEach((_, idx) => {
    const outcome = unifiedRes.results.get(idx);
    if (outcome) cssResolutionByDecl.set(idx, outcome);
  });
  const jsonResOffset = cssResult.declarations.length;
  const jsonResolutionByTok = new Map<number, ResolvedTokenResult>();
  jsonResult.tokens.forEach((_, idx) => {
    const outcome = unifiedRes.results.get(jsonResOffset + idx);
    if (outcome) jsonResolutionByTok.set(idx, outcome);
  });

  if (!isWithinBudget(budget)) {
    addWarning(warnings, "Processing time budget exceeded before semantic extraction.");
  }

  const colors = extractColors({
    sections: classified,
    cssDeclarations: cssResult.declarations,
    cssResolutions: cssResolutionByDecl,
    jsonTokens: jsonResult.tokens,
    jsonResolutions: jsonResolutionByTok,
    sourceAssociations,
  });
  const typography = extractTypography({
    sections: classified,
    cssDeclarations: cssResult.declarations,
    cssResolutions: cssResolutionByDecl,
    jsonTokens: jsonResult.tokens,
    jsonResolutions: jsonResolutionByTok,
    sourceAssociations,
  });
  const foundations = extractFoundations({
    sections: classified,
    cssDeclarations: cssResult.declarations,
    cssResolutions: cssResolutionByDecl,
    jsonTokens: jsonResult.tokens,
    jsonResolutions: jsonResolutionByTok,
    sourceAssociations,
  });

  resolveExtractedReferences(unifiedRes.definitions, colors, foundations, budget);

  const components = extractComponents({ sections: classified, sourceAssociations });
  const guidance = extractGuidance({
    sections: classified,
    frontmatter: ast.frontmatter,
    cssDeclarations: cssResult.declarations,
    cssResolutions: cssResolutionByDecl,
    sourceAssociations,
    warnings,
  });
  const conflicts = detectConflicts({
    cssDeclarations: cssResult.declarations,
    jsonTokens: jsonResult.tokens,
    colors,
    typography,
    spacing: foundations.spacing,
    shapes: foundations.shapes,
    surfaces: foundations.surfaces,
    components,
  });

  const cssDefs: TokenDef[] = [];
  const tailwindDefs: TokenDef[] = [];
  cssResult.declarations.forEach((decl, declIdx) => {
    const res = cssResolutionByDecl.get(declIdx);
    const entry: TokenDef = {
      name: decl.name,
      authoredValue: decl.authoredValue,
      ...(res?.resolvedValue && res.resolvedValue !== decl.authoredValue
        ? { resolvedValue: res.resolvedValue }
        : {}),
      category: decl.category,
      scope: decl.scope,
      selector: decl.selector,
      ...(decl.references[0] ? { reference: decl.references[0].raw } : {}),
      isCustomProperty: decl.isCustomProperty,
      resolutionStatus: res?.status ?? "literal",
    };
    if (decl.isTailwindTheme && tailwindDefs.length < 400) tailwindDefs.push(entry);
    else if (cssDefs.length < 600) cssDefs.push(entry);
  });

  const jsonDefs: TokenDef[] = jsonResult.tokens.slice(0, 400).map((tok, idx) => {
    const res = jsonResolutionByTok.get(idx);
    return {
      name: tok.name,
      authoredValue: tok.authoredValue,
      ...(res?.resolvedValue && res.resolvedValue !== tok.authoredValue
        ? { resolvedValue: res.resolvedValue }
        : {}),
      category: tok.category,
      ...(tok.type ? { type: tok.type } : {}),
      ...(tok.description ? { description: tok.description } : {}),
      ...(tok.references[0] ? { reference: tok.references[0] } : {}),
      isCustomProperty: false,
      resolutionStatus: res?.status ?? "literal",
    };
  });

  const recognizedCategories = [
    ...new Set(classified.flatMap((c) => c.categories).filter((cat) => cat !== "unclassified")),
  ];
  const unclassifiedSections = classified
    .filter((c) => c.categories.includes("unclassified") && c.section.title)
    .slice(0, 100)
    .map((c) => truncate(c.section.title, 240));
  const unresolvedReferences = unifiedRes.unresolvedReferences.slice(0, 200);
  const circularReferences = unifiedRes.circularReferences.slice(0, 100);

  const hasCoreDesign = Boolean(colors || typography);
  const hasAnyDesign = Boolean(
    hasCoreDesign ||
      foundations.spacing ||
      foundations.shapes ||
      foundations.surfaces ||
      foundations.layout ||
      components ||
      guidance.guidelines ||
      cssDefs.length > 0 ||
      tailwindDefs.length > 0 ||
      jsonDefs.length > 0,
  );
  const validationState: "valid" | "partial" | "failed" = hasCoreDesign
    ? conflicts.length > 0 || circularReferences.length > 0 || unresolvedReferences.length > 0
      ? "partial"
      : "valid"
    : hasAnyDesign
      ? "partial"
      : "failed";

  const candidate: TemplateDesignDataV2 = {
    schemaVersion: 2,
    ...(guidance.overview ? { overview: guidance.overview } : {}),
    ...(colors ? { colors } : {}),
    ...(typography ? { typography } : {}),
    ...(foundations.spacing ? { spacing: foundations.spacing } : {}),
    ...(foundations.shapes ? { shapes: foundations.shapes } : {}),
    ...(foundations.surfaces ? { surfaces: foundations.surfaces } : {}),
    ...(foundations.layout ? { layout: foundations.layout } : {}),
    ...(components ? { components } : {}),
    ...(guidance.motion ? { motion: guidance.motion } : {}),
    ...(guidance.responsive ? { responsive: guidance.responsive } : {}),
    ...(guidance.artDirection ? { artDirection: guidance.artDirection } : {}),
    ...(guidance.guidelines ? { guidelines: guidance.guidelines } : {}),
    ...(guidance.implementationGuidance
      ? { implementationGuidance: guidance.implementationGuidance }
      : {}),
    ...(cssDefs.length > 0 || tailwindDefs.length > 0 || jsonDefs.length > 0
      ? { tokenDefinitions: { css: cssDefs, tailwindTheme: tailwindDefs, json: jsonDefs } }
      : {}),
    provenance: { origin: options.origin ?? "parsed" },
    source: {
      sha256: input.sha256,
      byteLength: input.byteLength,
      encoding: input.encoding,
      lineCount: input.lineCount,
      sectionCount: ast.sections.length,
      ...(ast.frontmatter ? { hadFrontmatter: true } : {}),
      ...(ast.hadHtmlNodes ? { hadHtmlNodes: true } : {}),
    },
    parsing: {
      parserVersion: DESIGN_MD_PARSER_VERSION,
      validatedAt: nowIso,
      validationState,
      coverage: { recognizedCategories, unclassifiedSections },
      warnings,
      conflicts,
      unresolvedReferences,
      circularReferences,
      sourceAssociations,
    },
  };

  return {
    data: templateDesignDataV2Schema.parse(candidate),
    validationState,
    sourceSha256: input.sha256,
  };
}
