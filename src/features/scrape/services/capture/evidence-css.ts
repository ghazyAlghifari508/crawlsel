import { generate as generateCss, parse as parseCssValue, walk } from "css-tree";
import type {
  ValidatedVisualEvidence,
  VisualElementEvidence,
} from "~/features/scrape/types/design-evidence";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import type {
  CollectedCustomPropertyDeclaration,
  CollectedStyleDeclarationsResult,
} from "./evidence-declarations";

type CssEvidence = NonNullable<ValidatedVisualEvidence["cssEvidence"]>;

export function extractVarReferences(value: string): string[] {
  if (!value.includes("var(")) return [];
  const refs = new Set<string>();
  try {
    const ast = parseCssValue(value, { context: "value" });
    walk(ast, (node) => {
      if (node.type === "Function" && node.name.toLowerCase() === "var") {
        const first = node.children.first;
        if (first && first.type === "Identifier" && first.name.startsWith("--")) {
          refs.add(first.name);
        }
      }
    });
  } catch {
    for (const match of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (match[1]) refs.add(match[1]);
    }
  }
  return [...refs];
}

export function extractGradientColorStops(backgroundImage: string): string[] {
  if (!backgroundImage || backgroundImage === "none" || !backgroundImage.includes("gradient(")) {
    return [];
  }
  const stops: string[] = [];
  try {
    const ast = parseCssValue(backgroundImage, { context: "value" });
    walk(ast, (node) => {
      if (stops.length >= 12) return;
      if (node.type === "Hash") {
        stops.push(`#${node.value}`);
      } else if (
        node.type === "Function" &&
        /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)$/i.test(node.name)
      ) {
        const raw = generateCss(node);
        if (raw && raw.length <= 200) stops.push(raw);
      }
    });
  } catch {
    // Fault-tolerant: ignore unparseable gradient strings.
  }
  return stops;
}

/**
 * Links CSS custom property declarations to `var()` references in matched
 * rules and resolved computed element usages without promoting them to public
 * design tokens (DI-03).
 */
export function buildCustomPropertiesEvidence(
  elements: VisualElementEvidence[],
  cssom: CollectedStyleDeclarationsResult,
): CssEvidence["customProperties"] {
  const varRefsByName = new Map<string, Set<string>>();
  for (const declGroup of cssom.elements) {
    for (const decl of declGroup.declarations) {
      for (const [prop, value] of Object.entries(decl.properties)) {
        for (const varName of extractVarReferences(value)) {
          const set = varRefsByName.get(varName) ?? new Set<string>();
          set.add(prop.slice(0, 80));
          varRefsByName.set(varName, set);
        }
      }
    }
  }
  const usageByVar = new Map<string, { count: number; resolved?: string; inherited: boolean }>();
  for (const element of elements) {
    const vars = element.variables;
    if (!vars) continue;
    for (const [name, resolved] of Object.entries(vars)) {
      const current = usageByVar.get(name) ?? { count: 0, inherited: false };
      current.count += 1;
      current.resolved ??= resolved.slice(0, 500);
      if (current.count > 1) current.inherited = true;
      usageByVar.set(name, current);
    }
  }
  return (cssom.customProperties satisfies CollectedCustomPropertyDeclaration[])
    .slice(0, 200)
    .map((decl) => {
      const refProps = [...(varRefsByName.get(decl.name) ?? [])].slice(0, 16);
      const usage = usageByVar.get(decl.name);
      const resolvedValue =
        usage?.resolved ?? (normalizeColor(decl.declaredValue)?.css.slice(0, 500) || undefined);
      return {
        name: decl.name,
        declaredValue: decl.declaredValue,
        ...(resolvedValue ? { resolvedValue } : {}),
        scope: decl.scope,
        referenced: refProps.length > 0 || (usage?.count ?? 0) > 0,
        referencedByProperties: refProps,
        usedByElementCount: usage?.count ?? 0,
        inherited: usage?.inherited ?? false,
        ...(decl.condition ? { condition: decl.condition } : {}),
      };
    });
}
