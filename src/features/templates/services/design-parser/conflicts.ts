import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import type { ParsingConflict } from "~/features/templates/types/design-review";
import { truncate, uniqueId } from "./constants";
import type { ParsedCssDeclaration } from "./css-tokens";
import type { ParsedJsonToken } from "./json-tokens";

interface Candidate {
  value: string;
  heading?: string;
  line?: number;
  context?: string;
}

/**
 * Detects genuinely conflicting specifications across CSS, JSON, Markdown
 * tables/lists, typography, spacing, shapes, borders, shadows, and base
 * component properties. Never flags distinct semantic roles sharing one color
 * or distinct component variants/sizes/states.
 */
export function detectConflicts(input: {
  cssDeclarations: readonly ParsedCssDeclaration[];
  jsonTokens: readonly ParsedJsonToken[];
  colors: TemplateDesignDataV2["colors"];
  typography: TemplateDesignDataV2["typography"];
  spacing: TemplateDesignDataV2["spacing"];
  shapes: TemplateDesignDataV2["shapes"];
  surfaces: TemplateDesignDataV2["surfaces"];
  components: TemplateDesignDataV2["components"];
}): ParsingConflict[] {
  const conflicts: ParsingConflict[] = [];
  const usedIds = new Set<string>();

  const checkBucket = (
    kind: ParsingConflict["kind"],
    reason: ParsingConflict["reason"],
    bucket: Map<string, Candidate[]>,
  ) => {
    for (const [key, candidates] of bucket.entries()) {
      if (conflicts.length >= 200) return;
      const distinct = new Map<string, Candidate>();
      for (const candidate of candidates) {
        const norm = candidate.value.trim().toLowerCase();
        if (!distinct.has(norm)) distinct.set(norm, candidate);
      }
      if (distinct.size < 2) continue;
      conflicts.push({
        id: uniqueId("conflict", `${kind}-${key}`, usedIds),
        kind,
        key: truncate(key, 120),
        reason,
        candidates: [...distinct.values()].slice(0, 20).map((c) => ({
          value: truncate(c.value, 1_000),
          ...(c.heading ? { heading: truncate(c.heading, 240) } : {}),
          ...(c.line && c.line > 0 ? { line: c.line } : {}),
          ...(c.context ? { context: truncate(c.context, 120) } : {}),
        })),
        resolutionStatus: "unresolved",
      });
    }
  };

  const add = (bucket: Map<string, Candidate[]>, key: string, candidate: Candidate) => {
    const list = bucket.get(key) ?? [];
    list.push(candidate);
    bucket.set(key, list);
  };

  // 1. Conflicting CSS declarations within the SAME scope/selector.
  const cssByScope = new Map<string, Candidate[]>();
  for (const decl of input.cssDeclarations) {
    add(cssByScope, `${decl.scope} ${decl.name}`, {
      value: decl.authoredValue,
      heading: decl.heading || undefined,
      line: decl.line,
      context: decl.selector,
    });
  }
  checkBucket("css_token", "conflicting_values", cssByScope);

  // 2. Conflicting JSON tokens with the exact same path/name.
  const jsonByName = new Map<string, Candidate[]>();
  for (const tok of input.jsonTokens) {
    add(jsonByName, tok.name, {
      value: tok.authoredValue,
      heading: tok.heading || undefined,
      line: tok.line,
    });
  }
  checkBucket("json_token", "conflicting_values", jsonByName);

  // 3. Colors assigned to the exact same tokenName (distinct semantic roles sharing one color are valid).
  const colorByToken = new Map<string, Candidate[]>();
  const colorRefByToken = new Map<string, Candidate[]>();
  for (const entry of input.colors?.entries ?? []) {
    if (!entry.tokenName) continue;
    const key = entry.tokenName.toLowerCase();
    add(colorByToken, key, { value: entry.authoredValue, context: entry.role ?? entry.group });
    if (entry.reference) {
      add(colorRefByToken, key, { value: entry.reference, context: entry.role ?? entry.group });
    }
  }
  checkBucket("color", "conflicting_values", colorByToken);
  checkBucket("reference", "conflicting_reference", colorRefByToken);

  // 4. Typography scale entries with same style name but differing size/weight/lineHeight/family.
  const typeByStyle = new Map<string, Candidate[]>();
  for (const entry of input.typography?.scale ?? []) {
    const key = entry.name.toLowerCase();
    for (const [prop, val] of [
      ["fontSize", entry.fontSize],
      ["fontWeight", entry.fontWeight],
      ["lineHeight", entry.lineHeight],
      ["fontFamily", entry.fontFamily],
    ] as const) {
      if (val) add(typeByStyle, `${key} ${prop}`, { value: val, context: entry.role });
    }
  }
  checkBucket("typography", "conflicting_values", typeByStyle);

  // 5. Spacing, radius, border, shadow conflicts scoped appropriately.
  const spacingByKey = new Map<string, Candidate[]>();
  for (const entry of [
    ...(input.spacing?.scale ?? []),
    ...(input.spacing?.componentProperties ?? []),
  ]) {
    const scope = entry.componentScope ? `${entry.componentScope} ` : "";
    add(spacingByKey, `${scope}${entry.name}`.toLowerCase(), {
      value: entry.authoredValue,
      context: entry.property,
    });
  }
  checkBucket("spacing", "conflicting_values", spacingByKey);

  const radiusByKey = new Map<string, Candidate[]>();
  for (const entry of input.shapes?.radii ?? []) {
    const scope = entry.componentScope ? `${entry.componentScope} ` : "";
    add(radiusByKey, `${scope}${entry.name}`.toLowerCase(), { value: entry.authoredValue });
  }
  checkBucket("radius", "conflicting_values", radiusByKey);

  const borderByKey = new Map<string, Candidate[]>();
  for (const entry of input.shapes?.borders ?? []) {
    const val =
      entry.authoredValue ?? [entry.width, entry.style, entry.color].filter(Boolean).join(" ");
    if (!val) continue;
    const scope = entry.componentScope ? `${entry.componentScope} ` : "";
    add(borderByKey, `${scope}${entry.name}`.toLowerCase(), { value: val });
  }
  checkBucket("border", "conflicting_values", borderByKey);

  const shadowByKey = new Map<string, Candidate[]>();
  for (const entry of input.surfaces?.elevation ?? []) {
    add(shadowByKey, entry.name.toLowerCase(), { value: entry.authoredValue });
  }
  checkBucket("shadow", "conflicting_values", shadowByKey);

  // 6. Conflicting base properties for duplicate component entries with the same name.
  // Distinct variants/sizes/states/contexts inside one component are intentionally excluded.
  const compBaseProps = new Map<string, Candidate[]>();
  for (const comp of input.components ?? []) {
    const buckets = [
      comp.containerProperties,
      comp.internalLayout,
      comp.dimensions,
      comp.typography,
      comp.colors,
      comp.spacing,
      comp.borders,
      comp.radius,
      comp.shadows,
    ];
    for (const bag of buckets) {
      if (!bag) continue;
      for (const [prop, val] of Object.entries(bag)) {
        add(compBaseProps, `${comp.name.toLowerCase()} ${prop.toLowerCase()}`, {
          value: val,
          context: comp.name,
        });
      }
    }
  }
  checkBucket("component_property", "conflicting_values", compBaseProps);

  // Flag conflicting entries in-place without silently picking any winner.
  const matchesKey = (entryName: string, scope: string | undefined, kinds: string[]) => {
    const full = `${scope ? `${scope} ` : ""}${entryName}`.toLowerCase();
    const short = entryName.toLowerCase();
    return conflicts.some(
      (c) =>
        kinds.includes(c.kind) &&
        (c.key.toLowerCase() === full ||
          c.key.toLowerCase() === short ||
          c.key.toLowerCase().endsWith(` ${short}`)),
    );
  };

  for (const entry of input.colors?.entries ?? []) {
    if (
      entry.tokenName &&
      matchesKey(entry.tokenName, undefined, ["color", "css_token", "reference"])
    ) {
      entry.hasConflict = true;
    }
  }
  for (const entry of [
    ...(input.spacing?.scale ?? []),
    ...(input.spacing?.componentProperties ?? []),
  ]) {
    if (matchesKey(entry.name, entry.componentScope, ["spacing", "css_token"])) {
      entry.hasConflict = true;
    }
  }
  for (const entry of input.shapes?.radii ?? []) {
    if (matchesKey(entry.name, entry.componentScope, ["radius", "css_token"])) {
      entry.hasConflict = true;
    }
  }
  for (const entry of input.shapes?.borders ?? []) {
    if (matchesKey(entry.name, entry.componentScope, ["border", "css_token"])) {
      entry.hasConflict = true;
    }
  }
  for (const entry of input.surfaces?.elevation ?? []) {
    if (matchesKey(entry.name, undefined, ["shadow", "css_token"])) {
      entry.hasConflict = true;
    }
  }

  return conflicts;
}
