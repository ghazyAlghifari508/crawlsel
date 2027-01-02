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

function extractVarReferences(value: string): string[] {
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

function resolveChainedValue(
  raw: string,
  lookup: Map<string, string>,
  seen: Set<string>,
  depth = 0,
): string {
  if (!raw.includes("var(") || depth > 5) return raw;
  return raw.replace(
    /var\(\s*(--[\w-]+)(?:\s*,\s*([^)]+))?\s*\)/g,
    (match, name: string, fallback?: string) => {
      if (seen.has(name)) return fallback?.trim() || match;
      const next = lookup.get(name);
      if (!next) return fallback?.trim() || match;
      const branch = new Set(seen);
      branch.add(name);
      return resolveChainedValue(next, lookup, branch, depth + 1);
    },
  );
}

/**
 * Links CSS custom property declarations to `var()` references in matched
 * rules and resolved computed element usages (resolving active `@media`
 * overrides and chained `var()` references safely) without promoting them to
 * public design tokens (DI-03).
 */
export function buildCustomPropertiesEvidence(
  elements: VisualElementEvidence[],
  cssom: CollectedStyleDeclarationsResult,
  activeMediaConditions: ReadonlySet<string> = new Set(),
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
  // Prefer active media overrides over base root declarations when resolving chains.
  const declaredLookup = new Map<string, string>();
  const ordered = [...cssom.customProperties].sort((a, b) => {
    const rank = (entry: CollectedCustomPropertyDeclaration) =>
      entry.condition && activeMediaConditions.has(entry.condition)
        ? 2
        : entry.scope === "root"
          ? 1
          : 0;
    return rank(a) - rank(b);
  });
  for (const decl of ordered) {
    if (decl.condition && !activeMediaConditions.has(decl.condition)) continue;
    declaredLookup.set(decl.name, decl.declaredValue);
  }
  for (const decl of cssom.customProperties) {
    for (const refName of extractVarReferences(decl.declaredValue)) {
      const set = varRefsByName.get(refName) ?? new Set<string>();
      set.add(decl.name.slice(0, 80));
      varRefsByName.set(refName, set);
    }
  }
  return (cssom.customProperties satisfies CollectedCustomPropertyDeclaration[])
    .slice(0, 200)
    .map((decl) => {
      const refProps = [...(varRefsByName.get(decl.name) ?? [])].slice(0, 16);
      const usage = usageByVar.get(decl.name);
      const activeMatch =
        !decl.condition || activeMediaConditions.has(decl.condition)
          ? resolveChainedValue(decl.declaredValue, declaredLookup, new Set([decl.name]))
          : decl.declaredValue;
      const resolvedValue =
        usage?.resolved ??
        (normalizeColor(activeMatch)?.css.slice(0, 500) ||
          (activeMatch !== decl.declaredValue ? activeMatch.slice(0, 500) : undefined));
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
