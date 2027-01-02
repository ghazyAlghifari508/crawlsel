import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";

type Declaration = NonNullable<
  NonNullable<VisualElementEvidence["context"]>["declarations"]
>[number];

export interface CollectedCustomPropertyDeclaration {
  name: string;
  declaredValue: string;
  scope: "root" | "element" | "media";
  condition?: string;
}

export interface CollectedKeyframe {
  name: string;
  steps: string[];
  properties: string[];
}

export interface CollectedStyleDeclarationsResult {
  elements: { nodeId: number; declarations: Declaration[] }[];
  mediaQueries: { condition: string; active: boolean; source: "cssom" }[];
  keyframes: CollectedKeyframe[];
  reducedMotionQueries: string[];
  customProperties: CollectedCustomPropertyDeclaration[];
  stateSelectors: string[];
  visitedRules: number;
  visitedSheets: number;
  crossOriginSheetsSkipped: number;
  truncated: boolean;
}

/**
 * Bounded CSSOM observations inspired by GrapesJS `CssRule` metadata
 * (`mediaText`, `state`, `atRuleType`, `origin`). Kept self-contained for
 * Playwright serialization; avoid nested named function declarations (`tsx`
 * `keepNames` compatibility).
 */
export function collectStyleDeclarations(
  elements: { nodeId: number; selector: string }[],
): CollectedStyleDeclarationsResult {
  const targets = elements.flatMap(({ nodeId, selector }) => {
    try {
      const element = document.querySelector(selector);
      const declarations: Declaration[] = [];
      return element ? [{ nodeId, element, declarations }] : [];
    } catch {
      return [];
    }
  });
  const properties = [
    "width",
    "height",
    "min-width",
    "min-height",
    "max-width",
    "max-height",
    "display",
    "position",
    "overflow",
    "aspect-ratio",
    "grid-template-columns",
    "flex-direction",
    "flex-wrap",
    "align-items",
    "justify-content",
    "gap",
    "row-gap",
    "column-gap",
    "padding",
    "margin",
    "z-index",
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "line-height",
    "letter-spacing",
    "text-transform",
    "background-color",
    "background-image",
    "color",
    "border-color",
    "border-top-width",
    "border-top-style",
    "border-top-color",
    "border-right-width",
    "border-right-style",
    "border-right-color",
    "border-bottom-width",
    "border-bottom-style",
    "border-bottom-color",
    "border-left-width",
    "border-left-style",
    "border-left-color",
    "border-radius",
    "box-shadow",
    "opacity",
    "backdrop-filter",
    "transform",
    "outline",
    "transition",
    "transition-property",
    "transition-duration",
    "transition-timing-function",
    "animation",
    "animation-name",
    "animation-duration",
    "animation-timing-function",
    "fill",
    "stroke",
    "stroke-width",
    "object-fit",
    "object-position",
  ];
  const maxRules = 1200;
  const maxSheets = 100;
  const maxDeclarations = 24;
  const deadline = performance.now() + 750;
  let visitedRules = 0;
  let visitedSheets = 0;
  let crossOriginSheetsSkipped = 0;
  let truncated = false;
  const mediaMap = new Map<string, { condition: string; active: boolean; source: "cssom" }>();
  const keyframesMap = new Map<string, CollectedKeyframe>();
  const reducedMotionSet = new Set<string>();
  const stateSelectorSet = new Set<string>();
  const customPropsMap = new Map<string, CollectedCustomPropertyDeclaration>();
  const statePattern = /:(hover|focus-visible|focus-within|focus|active|disabled|checked)\b/;
  const attrStatePattern =
    /\[(aria-(?:selected|expanded|pressed|checked|current|disabled))[^\]]*\]/;

  const collector = {
    splitSelectors(selectorText: string): string[] {
      const parts: string[] = [];
      let depthParen = 0;
      let depthBracket = 0;
      let start = 0;
      for (let i = 0; i < selectorText.length; i += 1) {
        const ch = selectorText[i];
        if (ch === "(") depthParen += 1;
        else if (ch === ")" && depthParen > 0) depthParen -= 1;
        else if (ch === "[") depthBracket += 1;
        else if (ch === "]" && depthBracket > 0) depthBracket -= 1;
        else if (ch === "," && depthParen === 0 && depthBracket === 0) {
          const slice = selectorText.slice(start, i).trim();
          if (slice) parts.push(slice);
          start = i + 1;
        }
      }
      const tail = selectorText.slice(start).trim();
      if (tail) parts.push(tail);
      return parts.slice(0, 16);
    },
    extractState(selector: string): { base: string; state?: string } | null {
      if (selector.length > 400) return null;
      const stateMatch = selector.match(statePattern);
      const attrMatch = selector.match(attrStatePattern);
      const state = stateMatch?.[1] ?? attrMatch?.[1];
      if (!state) return { base: selector };
      if (stateSelectorSet.size < 60) stateSelectorSet.add(selector.slice(0, 300));
      let base = selector;
      if (stateMatch) {
        base = base.replace(
          /:(hover|focus-visible|focus-within|focus|active|disabled|checked)\b/g,
          "",
        );
      }
      base = base
        .replace(/:not\(\s*\)/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!base || base.endsWith(">") || base.endsWith("+") || base.endsWith("~")) return null;
      return { base, state };
    },
    recordCustomProperties(
      selectorText: string,
      style: CSSStyleDeclaration,
      condition?: string,
    ): void {
      if (customPropsMap.size >= 200) return;
      const isRootScope =
        !condition && /(?:^|,)\s*(?::root|html|body)\s*(?:,|$)/.test(selectorText);
      const scope: "root" | "element" | "media" = condition
        ? "media"
        : isRootScope
          ? "root"
          : "element";
      for (let i = 0; i < style.length && customPropsMap.size < 200; i += 1) {
        const name = style.item(i);
        if (!/^--[\w-]+$/.test(name)) continue;
        const declaredValue = style.getPropertyValue(name).trim().slice(0, 500);
        if (!declaredValue || /url\s*\(/i.test(declaredValue)) continue;
        const key = `${name}|${scope}|${condition ?? ""}`;
        if (!customPropsMap.has(key)) {
          customPropsMap.set(key, {
            name: name.slice(0, 160),
            declaredValue,
            scope,
            ...(condition ? { condition: condition.slice(0, 300) } : {}),
          });
        }
      }
    },
    record(
      target: (typeof targets)[number],
      style: CSSStyleDeclaration,
      origin: "author" | "inline",
      condition?: string,
      active?: boolean,
      state?: string,
      atRuleType?: "media" | "supports" | "container" | "layer",
    ): void {
      const values: Record<string, string> = {};
      for (const property of properties) {
        const value = style.getPropertyValue(property).trim();
        if (value && value.length <= 250 && !/url\s*\(/i.test(value)) values[property] = value;
      }
      if (Object.keys(values).length && target.declarations.length < maxDeclarations) {
        target.declarations.push({
          properties: values,
          origin,
          ...(condition ? { condition, active } : {}),
          ...(state ? { state } : {}),
          ...(atRuleType ? { atRuleType } : {}),
        });
      }
    },
    visit(
      rules: CSSRuleList,
      condition?: string,
      active?: boolean,
      atRuleType?: "media" | "supports" | "container" | "layer",
      depth = 0,
    ): void {
      if (depth > 4) return;
      for (const rule of rules) {
        if (visitedRules >= maxRules || performance.now() > deadline) {
          truncated = true;
          return;
        }
        visitedRules += 1;
        if (rule instanceof CSSMediaRule) {
          const query = rule.conditionText.slice(0, 250);
          const queryActive = active !== false && matchMedia(rule.conditionText).matches;
          const combined = condition ? `${condition} and ${query}`.slice(0, 500) : query;
          if (mediaMap.size < 80 && !mediaMap.has(`${combined}|${queryActive}`)) {
            mediaMap.set(`${combined}|${queryActive}`, {
              condition: combined,
              active: queryActive,
              source: "cssom",
            });
          }
          if (/prefers-reduced-motion/i.test(query) && reducedMotionSet.size < 20) {
            reducedMotionSet.add(query.slice(0, 300));
          }
          collector.visit(rule.cssRules, combined, queryActive, "media", depth + 1);
        } else if (rule instanceof CSSSupportsRule) {
          if (CSS.supports(rule.conditionText)) {
            collector.visit(rule.cssRules, condition, active, atRuleType ?? "supports", depth + 1);
          }
        } else if (typeof CSSKeyframesRule !== "undefined" && rule instanceof CSSKeyframesRule) {
          const name = rule.name.slice(0, 160);
          if (name && keyframesMap.size < 40 && !keyframesMap.has(name)) {
            const steps: string[] = [];
            const propSet = new Set<string>();
            for (const kf of Array.from(rule.cssRules).slice(0, 24)) {
              if (kf instanceof CSSKeyframeRule) {
                steps.push(kf.keyText.slice(0, 60));
                for (let i = 0; i < kf.style.length && propSet.size < 24; i += 1) {
                  propSet.add(kf.style.item(i).slice(0, 80));
                }
              }
            }
            keyframesMap.set(name, { name, steps, properties: [...propSet] });
          }
        } else if (rule instanceof CSSStyleRule) {
          const rawSelector = rule.selectorText;
          if (rawSelector.length > 800) continue;
          collector.recordCustomProperties(rawSelector, rule.style, condition);
          const selectors = collector.splitSelectors(rawSelector);
          const extracted = selectors
            .map((sel) => collector.extractState(sel))
            .filter((item): item is { base: string; state?: string } => item !== null);
          if (!extracted.length) continue;
          for (const target of targets) {
            if (performance.now() > deadline) {
              truncated = true;
              return;
            }
            if (target.declarations.length >= maxDeclarations) continue;
            for (const item of extracted) {
              try {
                if (target.element.matches(item.base)) {
                  collector.record(
                    target,
                    rule.style,
                    "author",
                    condition,
                    active,
                    item.state,
                    atRuleType,
                  );
                  break;
                }
              } catch {
                /* unsupported selector */
              }
            }
          }
        } else if (typeof CSSGroupingRule !== "undefined" && rule instanceof CSSGroupingRule) {
          const nextType =
            typeof CSSContainerRule !== "undefined" && rule instanceof CSSContainerRule
              ? "container"
              : typeof CSSLayerBlockRule !== "undefined" && rule instanceof CSSLayerBlockRule
                ? "layer"
                : atRuleType;
          collector.visit(rule.cssRules, condition, active, nextType, depth + 1);
        }
      }
    },
  };

  for (const target of targets) {
    if (target.element instanceof HTMLElement && target.element.style.length) {
      collector.record(target, target.element.style, "inline");
    }
  }
  for (const sheet of Array.from(document.styleSheets).slice(0, maxSheets)) {
    if (visitedRules >= maxRules || performance.now() > deadline) {
      truncated = true;
      break;
    }
    if (sheet.disabled) continue;
    visitedSheets += 1;
    try {
      collector.visit(sheet.cssRules);
    } catch {
      crossOriginSheetsSkipped += 1;
    }
  }

  return {
    elements: targets
      .filter((target) => target.declarations.length)
      .map(({ nodeId, declarations }) => ({ nodeId, declarations })),
    mediaQueries: [...mediaMap.values()],
    keyframes: [...keyframesMap.values()],
    reducedMotionQueries: [...reducedMotionSet],
    customProperties: [...customPropsMap.values()],
    stateSelectors: [...stateSelectorSet],
    visitedRules,
    visitedSheets,
    crossOriginSheetsSkipped,
    truncated,
  };
}
