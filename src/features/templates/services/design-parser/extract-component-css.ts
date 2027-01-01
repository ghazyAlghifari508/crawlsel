import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import { truncate } from "./constants";
import { parseCssBlocks } from "./css-tokens";
import type { AstCodeBlock } from "./markdown-ast";

type ComponentSpec = NonNullable<TemplateDesignDataV2["components"]>[number];
type ComponentState = NonNullable<ComponentSpec["states"]>[number];

const PSEUDO_STATE_RE = /:(hover|focus-visible|focus-within|focus|active|disabled|checked)\b/i;

/**
 * Extracts structured base properties and interaction pseudo-state overrides
 * from CSS code examples inside a component section without executing CSS.
 */
export function applyComponentCssExamples(input: {
  codeBlocks: readonly AstCodeBlock[];
  heading: string;
  assignBuckets: (comp: ComponentSpec, props: Record<string, string>) => void;
  comp: ComponentSpec;
  states: ComponentState[];
}): void {
  if (input.codeBlocks.length === 0) return;
  const parsed = parseCssBlocks(
    input.codeBlocks.map((block) => ({ block, heading: input.heading })),
  );
  if (parsed.declarations.length === 0) return;

  const baseProps: Record<string, string> = {};
  const byState = new Map<string, Record<string, string>>();

  for (const decl of parsed.declarations) {
    if (decl.isCustomProperty) continue;
    const stateMatch = decl.selector.match(PSEUDO_STATE_RE);
    if (stateMatch?.[1]) {
      const stateName = stateMatch[1].toLowerCase();
      const bag = byState.get(stateName) ?? {};
      bag[truncate(decl.name, 120)] = truncate(decl.authoredValue, 1_000);
      byState.set(stateName, bag);
    } else if (decl.selector !== ":root" && decl.selector !== "@theme") {
      if (!(decl.name in baseProps)) {
        baseProps[truncate(decl.name, 120)] = truncate(decl.authoredValue, 1_000);
      }
    }
  }

  if (Object.keys(baseProps).length > 0) {
    input.assignBuckets(input.comp, baseProps);
  }
  for (const [stateName, props] of byState.entries()) {
    if (input.states.length >= 20) break;
    if (input.states.some((s) => s.state.toLowerCase() === stateName)) continue;
    input.states.push({ state: stateName, properties: props });
  }
}
