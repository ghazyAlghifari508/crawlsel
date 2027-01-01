import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";

type Declaration = NonNullable<
  NonNullable<VisualElementEvidence["context"]>["declarations"]
>[number];

/** Bounded CSSOM observations. A matching rule is a declaration, not proof of the cascade or interaction. */
export function collectStyleDeclarations(
  elements: { nodeId: number; selector: string }[],
): { nodeId: number; declarations: Declaration[] }[] {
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
    "grid-template-columns",
    "flex-direction",
    "flex-wrap",
    "gap",
    "padding",
    "font-size",
    "line-height",
    "background-color",
    "color",
    "border-color",
    "border-radius",
    "box-shadow",
    "opacity",
    "transform",
    "outline",
    "transition",
  ];
  const deadline = performance.now() + 350;
  let visited = 0;
  const collector = {
    record(
      target: (typeof targets)[number],
      style: CSSStyleDeclaration,
      condition?: string,
      active?: boolean,
      state?: string,
    ) {
      const values: Record<string, string> = {};
      for (const property of properties) {
        const value = style.getPropertyValue(property).trim();
        if (value && value.length <= 250 && !/url\s*\(/i.test(value)) values[property] = value;
      }
      if (Object.keys(values).length && target.declarations.length < 24)
        target.declarations.push({
          properties: values,
          ...(condition ? { condition, active } : {}),
          ...(state ? { state } : {}),
        });
    },
    visit(rules: CSSRuleList, condition?: string, active?: boolean, depth = 0): void {
      if (depth > 3) return;
      for (const rule of rules) {
        if (visited++ >= 250 || performance.now() > deadline) return;
        if (rule instanceof CSSMediaRule) {
          const query = rule.conditionText.slice(0, 250);
          collector.visit(
            rule.cssRules,
            condition ? `${condition} and ${query}`.slice(0, 500) : query,
            active !== false && matchMedia(rule.conditionText).matches,
            depth + 1,
          );
        } else if (rule instanceof CSSSupportsRule) {
          if (CSS.supports(rule.conditionText))
            collector.visit(rule.cssRules, condition, active, depth + 1);
        } else if (rule instanceof CSSStyleRule) {
          const selector = rule.selectorText;
          if (selector.length > 500) continue;
          const state = !selector.includes(",")
            ? selector.match(/:(hover|focus-visible|focus|active|disabled)$/)?.[1]
            : undefined;
          const base = state ? selector.slice(0, -(state.length + 1)) : selector;
          if (!base) continue;
          for (const target of targets) {
            if (performance.now() > deadline) return;
            if (target.declarations.length >= 24) continue;
            try {
              if (target.element.matches(base))
                collector.record(target, rule.style, condition, active, state);
            } catch {
              /* unsupported selector */
            }
          }
        } else if (typeof CSSGroupingRule !== "undefined" && rule instanceof CSSGroupingRule) {
          collector.visit(rule.cssRules, condition, active, depth + 1);
        }
      }
    },
  };
  for (const target of targets)
    if (target.element instanceof HTMLElement && target.element.style.length)
      collector.record(target, target.element.style);
  for (const sheet of Array.from(document.styleSheets).slice(0, 50)) {
    if (visited >= 250 || performance.now() > deadline) break;
    try {
      if (!sheet.disabled) collector.visit(sheet.cssRules);
    } catch {
      /* cross-origin CSSOM unavailable */
    }
  }
  return targets
    .filter((target) => target.declarations.length)
    .map(({ nodeId, declarations }) => ({ nodeId, declarations }));
}
