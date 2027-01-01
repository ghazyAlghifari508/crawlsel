import { type Atrule, type CssNode, generate, parse, type Rule, walk } from "css-tree";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import {
  addWarning,
  hasExternalCssUrl,
  isUnsafeCssValue,
  PARSER_LIMITS,
  type TokenCategory,
  truncate,
} from "./constants";
import type { AstCodeBlock } from "./markdown-ast";

export interface CssReference {
  raw: string;
  name: string;
  fallback?: string;
}

export interface ParsedCssDeclaration {
  name: string;
  authoredValue: string;
  category: TokenCategory;
  selector: string;
  scope: string;
  isCustomProperty: boolean;
  isTailwindTheme: boolean;
  references: CssReference[];
  codeBlockIndex: number;
  line: number;
  heading: string;
}

export interface CssParseResult {
  declarations: ParsedCssDeclaration[];
  warnings: string[];
}

function classifyByProperty(name: string, value: string, isCustom: boolean): TokenCategory {
  const lower = name.toLowerCase();
  if (isCustom) {
    if (
      /^--(?:color|colour|bg|background|fg|foreground|ink|surface|canvas|accent|brand|border-color)/.test(
        lower,
      )
    ) {
      return "color";
    }
    if (/^--(?:font|text|leading|tracking|type|line-height|letter-spacing)(?:-|$)/.test(lower)) {
      if (/^--text-color|^--text-decoration-color/.test(lower)) return "color";
      return "typography";
    }
    if (/^--(?:spacing|space|gap|pad|padding|margin)(?:-|$)/.test(lower)) return "spacing";
    if (/^--(?:radius|radii|rounded|corner)(?:-|$)/.test(lower)) return "radius";
    if (/^--border(?:-|$)/.test(lower)) return "border";
    if (/^--(?:shadow|elevation|inset-shadow)(?:-|$)/.test(lower)) return "shadow";
    if (/^--(?:ease|motion|duration|transition|animate|animation)(?:-|$)/.test(lower))
      return "motion";
    if (/^--(?:container|breakpoint|width|max-width|grid|layout|size)(?:-|$)/.test(lower))
      return "layout";
    if (normalizeColor(value)) return "color";
    return "other";
  }

  if (
    /^(?:color|background-color|border(?:-(?:top|right|bottom|left))?-color|fill|stroke|outline-color|caret-color|accent-color)$/.test(
      lower,
    )
  ) {
    return "color";
  }
  if (
    /^(?:font|font-family|font-size|font-weight|font-style|font-feature-settings|font-variation-settings|line-height|letter-spacing|text-transform)$/.test(
      lower,
    )
  ) {
    return "typography";
  }
  if (
    /^(?:padding|margin|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left|inline|block))?$/.test(
      lower,
    )
  ) {
    return "spacing";
  }
  if (/^border(?:-(?:top|bottom)-(?:left|right))?-radius$/.test(lower)) return "radius";
  if (/^border(?:-(?:top|right|bottom|left))?(?:-(?:width|style))?$/.test(lower)) return "border";
  if (lower === "box-shadow" || lower === "text-shadow") return "shadow";
  if (/^(?:transition|animation)(?:-|$)/.test(lower)) return "motion";
  if (
    /^(?:display|position|grid-|flex-|align-|justify-|(?:min-|max-)?(?:width|height)|aspect-ratio)/.test(
      lower,
    )
  ) {
    return "layout";
  }
  return "other";
}

function extractVarReferences(valueNode: CssNode): CssReference[] {
  const refs: CssReference[] = [];
  walk(valueNode, {
    visit: "Function",
    enter(fnNode) {
      if (fnNode.name.toLowerCase() !== "var") return;
      const children = fnNode.children.toArray();
      let name = "";
      let commaIndex = -1;
      for (let i = 0; i < children.length; i += 1) {
        const node = children[i];
        if (!node) continue;
        if (commaIndex === -1 && node.type === "Identifier" && node.name.startsWith("--")) {
          name = node.name;
        } else if (commaIndex === -1 && node.type === "Operator" && node.value === ",") {
          commaIndex = i;
        }
      }
      if (!name) return;
      const fallback =
        commaIndex >= 0
          ? children
              .slice(commaIndex + 1)
              .map((child) => generate(child))
              .join("")
              .trim()
          : undefined;
      refs.push({
        raw: generate(fnNode).trim(),
        name,
        ...(fallback ? { fallback } : {}),
      });
    },
  });
  return refs;
}

function normalizeScope(selector: string, isTailwindTheme: boolean): string {
  if (isTailwindTheme) return "@theme";
  const trimmed = selector.trim();
  if (!trimmed || trimmed === ":root" || trimmed === "html" || trimmed === ":host") return ":root";
  return truncate(trimmed, 80);
}

function parseSingleCssBlock(
  block: AstCodeBlock,
  heading: string,
  remaining: number,
  warnings: string[],
): ParsedCssDeclaration[] {
  if (block.value.length > PARSER_LIMITS.maxCssBytesPerBlock) {
    addWarning(warnings, `CSS block at line ${block.line} exceeded size limit and was skipped.`);
    return [];
  }

  let ast: CssNode;
  try {
    ast = parse(block.value, {
      positions: true,
      parseAtrulePrelude: true,
      parseRulePrelude: true,
      parseValue: true,
      onParseError: () => {
        // Tolerate partial CSS snippets without throwing.
      },
    });
  } catch {
    addWarning(warnings, `CSS block at line ${block.line} could not be parsed safely.`);
    return [];
  }

  const out: ParsedCssDeclaration[] = [];

  const collectFromNode = (node: CssNode, selector: string, isTailwindTheme: boolean): void => {
    if (out.length >= remaining) return;
    if (node.type === "Atrule") {
      const atrule: Atrule = node;
      const atName = atrule.name.toLowerCase();
      if (atName === "import") {
        addWarning(warnings, `CSS @import at line ${block.line} was ignored and never fetched.`);
        return;
      }
      if (atName === "theme") {
        const prelude = atrule.prelude ? generate(atrule.prelude).trim() : "";
        const themeSelector = prelude ? `@theme ${prelude}` : "@theme";
        if (atrule.block) {
          for (const child of atrule.block.children) {
            collectFromNode(child, themeSelector, true);
          }
        }
        return;
      }
      if (atrule.block) {
        const mediaPrefix = `@${atName}${atrule.prelude ? ` ${generate(atrule.prelude).trim()}` : ""}`;
        for (const child of atrule.block.children) {
          collectFromNode(child, mediaPrefix, isTailwindTheme);
        }
      }
      return;
    }

    if (node.type === "Rule") {
      const rule: Rule = node;
      const ruleSelector = rule.prelude ? generate(rule.prelude).trim() : selector;
      for (const child of rule.block.children) {
        collectFromNode(child, ruleSelector, isTailwindTheme);
      }
      return;
    }

    if (node.type === "Declaration") {
      const propName = node.property.trim();
      const rawValue = generate(node.value).trim();
      if (!propName || !rawValue) return;
      if (isUnsafeCssValue(rawValue)) {
        addWarning(
          warnings,
          `Unsafe CSS value for "${propName}" at line ${block.line} was excluded.`,
        );
        return;
      }
      if (hasExternalCssUrl(rawValue)) {
        addWarning(
          warnings,
          `External CSS url() in "${propName}" was preserved as text and never fetched.`,
        );
      }
      const isCustom = propName.startsWith("--");
      const references = extractVarReferences(node.value);
      const declLine = block.line + (node.loc ? node.loc.start.line - 1 : 0);
      out.push({
        name: truncate(propName, 120),
        authoredValue: truncate(rawValue, 1_000),
        category: classifyByProperty(propName, rawValue, isCustom),
        selector: truncate(selector || ":root", 120),
        scope: normalizeScope(selector, isTailwindTheme),
        isCustomProperty: isCustom,
        isTailwindTheme,
        references,
        codeBlockIndex: block.index,
        line: declLine,
        heading,
      });
    }
  };

  if (ast.type === "StyleSheet") {
    for (const child of ast.children) {
      collectFromNode(child, ":root", false);
      if (out.length >= remaining) {
        addWarning(warnings, "CSS declaration count reached configured limit.");
        break;
      }
    }
  }

  return out;
}

const CSS_LANGS = new Set(["css", "postcss", "tailwindcss", "tailwind", "pcss"]);

/**
 * Safely parses CSS fenced code blocks with css-tree AST. Never executes styles,
 * never injects into application CSS, and never follows @import or url().
 */
export function parseCssBlocks(
  blocks: readonly { block: AstCodeBlock; heading: string }[],
): CssParseResult {
  const declarations: ParsedCssDeclaration[] = [];
  const warnings: string[] = [];

  for (const { block, heading } of blocks) {
    if (!CSS_LANGS.has(block.lang)) continue;
    const remaining = PARSER_LIMITS.maxCssDeclarations - declarations.length;
    if (remaining <= 0) {
      addWarning(warnings, "CSS declaration limit reached; remaining CSS blocks skipped.");
      break;
    }
    declarations.push(...parseSingleCssBlock(block, heading, remaining, warnings));
  }

  return { declarations, warnings };
}
