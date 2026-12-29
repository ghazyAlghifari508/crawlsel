import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import { type GroupedMeasurement, groupMeasurements } from "./measurements";
import { AUDIT_LIMIT, pxOf, rolesFor } from "./shape-measure";

// Spacing normalization. Raw grouping already collapses identical
// property/value pairs, but a flat list of "padding · 1 element" rows is an
// audit dump, not a design system. This module assigns each measured value to
// the context it was measured in so the document can describe usage.
//
// Radius, elevation and surface tokens live in their own modules; their public
// names stay reachable from here because consumers import them from this path.

export { normalizeRadii, type RadiusPurpose, type RadiusToken } from "./normalize-radius";
export { normalizeBorders, normalizeElevation, normalizeSurfaces } from "./normalize-surface";

export type SpacingPurpose =
  | "Section gap"
  | "Container max-width"
  | "Card padding"
  | "Section padding"
  | "Action padding"
  | "Element gap"
  | "Navigation spacing"
  | "Repeated spacing scale"
  | "Measured spacing";

export interface SpacingToken {
  purpose: SpacingPurpose;
  property: string;
  value: string;
  valuePx: number;
  frequency: number;
  /** Element roles this value was measured on. */
  roles: string[];
  selectors: string[];
  /** True when the value is part of a repeated numeric scale. */
  onScale: boolean;
}

// Collapses a uniform multi-value shorthand ("16px 16px 16px 16px") into its
// single canonical value. Mixed shorthands ("14px 20px") are kept raw: reducing
// them to one number would invent a measurement that was never taken.
function canonicalSpacingValue(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return value;
  const first = parts[0] ?? "";
  if (parts.every((part) => part === first)) return first;
  return value;
}

// An observed step must explain at least three distinct spacing values and
// almost all sampled padding/gap observations. A dominant single value or a
// mathematical divisor absent from the capture cannot establish a system.
const BASE_UNIT_COVERAGE = 0.9;
const MIN_DISTINCT_STEPS = 3;
const isMultiple = (value: number, step: number) =>
  Math.abs(value / step - Math.round(value / step)) < 1e-8;

export function inferSpacingBaseUnit(elements: VisualElementEvidence[]): number {
  const observations = groupMeasurements(elements, ["padding", "gap"])
    .map((group) => ({
      value: pxOf(canonicalSpacingValue(group.value)),
      frequency: group.frequency,
    }))
    .filter((entry) => Number.isFinite(entry.value) && entry.value > 0);
  const total = observations.reduce((sum, entry) => sum + entry.frequency, 0);
  const candidates = [...new Set(observations.map((entry) => entry.value))].sort((a, b) => b - a);
  for (const candidate of candidates) {
    const covered = observations.filter((entry) => isMultiple(entry.value, candidate));
    if (new Set(covered.map((entry) => entry.value)).size < MIN_DISTINCT_STEPS) continue;
    if (covered.reduce((sum, entry) => sum + entry.frequency, 0) / total >= BASE_UNIT_COVERAGE)
      return candidate;
  }
  return Number.NaN;
}

// Classifies a spacing value by the context it was measured in. A value only
// receives a purpose its evidence supports; everything else stays "measured".
const CONTAINER_ROLES = ["main", "section", "header", "footer", "article"] as const;

function classifySpacingToken(
  group: GroupedMeasurement,
  elements: VisualElementEvidence[],
  baseUnit: number,
): SpacingToken {
  const roles = rolesFor(elements, group.property, group.value);
  const valuePx = pxOf(canonicalSpacingValue(group.value));
  const onScale =
    Number.isFinite(baseUnit) &&
    baseUnit > 0 &&
    Number.isFinite(valuePx) &&
    valuePx > 0 &&
    isMultiple(valuePx, baseUnit);
  let purpose: SpacingPurpose = "Measured spacing";
  // A max-width on a single small element is not the page container. The class
  // is claimed only when a page-level role or a repeated measurement supports
  // it; otherwise the value stays a measured spacing observation.
  const containerEvidence =
    group.frequency >= 2 ||
    roles.some((role) => (CONTAINER_ROLES as readonly string[]).includes(role));
  if (group.property === "max-width") {
    if (containerEvidence) purpose = "Container max-width";
  } else if (roles.includes("nav")) purpose = "Navigation spacing";
  else if (roles.includes("cta") && group.property === "padding") purpose = "Action padding";
  else if (group.property === "padding" && roles.includes("card")) purpose = "Card padding";
  else if (
    group.property === "padding" &&
    roles.some((role) => CONTAINER_ROLES.some((container) => container === role))
  )
    purpose = "Section padding";
  else if (group.property === "gap" && group.frequency >= 2) purpose = "Element gap";
  else if (
    group.property === "margin" &&
    roles.some((role) => CONTAINER_ROLES.some((container) => container === role))
  )
    purpose = "Section gap";
  else if (onScale && group.frequency >= 2) purpose = "Repeated spacing scale";
  return {
    purpose,
    property: group.property,
    value: group.value,
    valuePx,
    frequency: group.frequency,
    roles: roles.slice(0, 6),
    selectors: group.selectors.slice(0, AUDIT_LIMIT),
    onScale,
  };
}

export function normalizeSpacing(elements: VisualElementEvidence[]): {
  tokens: SpacingToken[];
  baseUnit: number;
} {
  const baseUnit = inferSpacingBaseUnit(elements);
  const classified = groupMeasurements(elements, ["padding", "margin", "gap", "max-width"])
    .map((group) => classifySpacingToken(group, elements, baseUnit))
    .map((token) => ({ ...token, value: canonicalSpacingValue(token.value) }));
  // Equivalent shorthands measured in different spellings describe one token,
  // so their frequencies merge instead of appearing as separate rows.
  const merged = new Map<string, SpacingToken>();
  for (const token of classified) {
    const key = `${token.property}\u0000${token.purpose}\u0000${token.value}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, token);
      continue;
    }
    existing.frequency += token.frequency;
    for (const role of token.roles)
      if (!existing.roles.includes(role) && existing.roles.length < 6) existing.roles.push(role);
    for (const selector of token.selectors)
      if (!existing.selectors.includes(selector) && existing.selectors.length < AUDIT_LIMIT)
        existing.selectors.push(selector);
  }
  const tokens = [...merged.values()]
    // A value measured on a single generic element is not yet a system token;
    // it is kept only when its context proves a purpose.
    // Zero measurements are CSS reset defaults, not design rhythm: they are
    // kept only when an action component was measured square on purpose.
    // Navigation and container zeros carry no spacing decision.
    .filter((token) => {
      if (token.valuePx === 0) return token.purpose === "Action padding";
      return (
        token.frequency > 1 ||
        token.purpose !== "Measured spacing" ||
        token.roles.some((role) => role !== "element")
      );
    })
    .sort(
      (a, b) =>
        b.frequency - a.frequency ||
        (Number.isFinite(b.valuePx) ? b.valuePx : 0) - (Number.isFinite(a.valuePx) ? a.valuePx : 0),
    );
  return { tokens, baseUnit };
}
