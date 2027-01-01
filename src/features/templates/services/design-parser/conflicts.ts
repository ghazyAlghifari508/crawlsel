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
 * Detects genuinely conflicting specifications without flagging distinct
 * semantic roles that share one value or distinct component variants.
 */
export function detectConflicts(input: {
  cssDeclarations: readonly ParsedCssDeclaration[];
  jsonTokens: readonly ParsedJsonToken[];
  colors: TemplateDesignDataV2["colors"];
  spacing: TemplateDesignDataV2["spacing"];
  shapes: TemplateDesignDataV2["shapes"];
  surfaces: TemplateDesignDataV2["surfaces"];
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

  // 1. Conflicting CSS declarations within the SAME scope/selector.
  const cssByScope = new Map<string, Candidate[]>();
  for (const decl of input.cssDeclarations) {
    const key = `${decl.scope} ${decl.name}`;
    const bucket = cssByScope.get(key) ?? [];
    bucket.push({
      value: decl.authoredValue,
      heading: decl.heading || undefined,
      line: decl.line,
      context: decl.selector,
    });
    cssByScope.set(key, bucket);
  }
  checkBucket("css_token", "conflicting_values", cssByScope);

  // 2. Conflicting JSON tokens with the exact same path/name.
  const jsonByName = new Map<string, Candidate[]>();
  for (const tok of input.jsonTokens) {
    const bucket = jsonByName.get(tok.name) ?? [];
    bucket.push({
      value: tok.authoredValue,
      heading: tok.heading || undefined,
      line: tok.line,
    });
    jsonByName.set(tok.name, bucket);
  }
  checkBucket("json_token", "conflicting_values", jsonByName);

  // 3. Conflicting colors assigned to the exact same tokenName (distinct roles sharing one value are OK).
  const colorByToken = new Map<string, Candidate[]>();
  for (const entry of input.colors?.entries ?? []) {
    if (!entry.tokenName) continue;
    const key = entry.tokenName.toLowerCase();
    const bucket = colorByToken.get(key) ?? [];
    bucket.push({ value: entry.authoredValue, context: entry.role ?? entry.group });
    colorByToken.set(key, bucket);
  }
  checkBucket("color", "conflicting_values", colorByToken);

  // Flag conflicting entries in-place without silently overwriting any authored value.
  const conflictedKeys = new Set(conflicts.map((c) => c.key.toLowerCase()));
  for (const entry of input.colors?.entries ?? []) {
    const tokenKey = entry.tokenName?.toLowerCase();
    if (
      (tokenKey && conflictedKeys.has(tokenKey)) ||
      (tokenKey &&
        conflicts.some(
          (c) => c.kind === "css_token" && c.key.toLowerCase().endsWith(` ${tokenKey}`),
        ))
    ) {
      entry.hasConflict = true;
    }
  }
  for (const entry of [
    ...(input.spacing?.scale ?? []),
    ...(input.spacing?.componentProperties ?? []),
  ]) {
    if (
      conflicts.some(
        (c) =>
          c.key.toLowerCase().endsWith(` ${entry.name.toLowerCase()}`) ||
          c.key.toLowerCase() === entry.name.toLowerCase(),
      )
    ) {
      entry.hasConflict = true;
    }
  }
  for (const entry of input.shapes?.radii ?? []) {
    if (
      conflicts.some(
        (c) =>
          c.key.toLowerCase().endsWith(` ${entry.name.toLowerCase()}`) ||
          c.key.toLowerCase() === entry.name.toLowerCase(),
      )
    ) {
      entry.hasConflict = true;
    }
  }
  for (const entry of input.surfaces?.elevation ?? []) {
    if (
      conflicts.some(
        (c) =>
          c.key.toLowerCase().endsWith(` ${entry.name.toLowerCase()}`) ||
          c.key.toLowerCase() === entry.name.toLowerCase(),
      )
    ) {
      entry.hasConflict = true;
    }
  }

  return conflicts;
}
