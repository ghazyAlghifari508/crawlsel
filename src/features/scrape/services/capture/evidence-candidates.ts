import { createHash } from "node:crypto";
import type {
  ValidatedVisualEvidence,
  VisualElementEvidence,
} from "~/features/scrape/types/design-evidence";

type ComponentCandidate = NonNullable<ValidatedVisualEvidence["componentCandidates"]>[number];
type LayoutMode = NonNullable<ValidatedVisualEvidence["layoutRelationships"]>[number]["mode"];

const INTERACTIVE_ROLES = new Set([
  "cta",
  "tab",
  "input",
  "select",
  "selection",
  "a",
  "nav-link",
  "menu-item",
]);

const CANDIDATE_ROLES = new Set([
  ...INTERACTIVE_ROLES,
  "card",
  "dialog",
  "tab-list",
  "tab-panel",
  "menu",
  "table",
  "tooltip",
  "status",
  "list",
  "list-item",
  "nav",
]);

function bucketDim(value: number): string {
  if (value <= 4) return "xs-line";
  if (value <= 24) return "icon";
  if (value <= 64) return "compact";
  if (value <= 240) return "medium";
  if (value <= 640) return "wide";
  return "large";
}

function hasPositiveValue(raw: string | undefined): boolean {
  if (!raw) return false;
  return (raw.match(/-?\d*\.?\d+/g) ?? []).some((part) => Number.parseFloat(part) > 0);
}

function diffStyleKeys(a: VisualElementEvidence, b: VisualElementEvidence): string[] {
  const keys = [
    "background-color",
    "color",
    "font-size",
    "font-weight",
    "padding",
    "border-radius",
    "border-top-width",
    "box-shadow",
    "display",
    "gap",
  ];
  return keys.filter((key) => (a.properties[key] ?? "") !== (b.properties[key] ?? ""));
}

function bucketHeight(value: number): string {
  if (value <= 4) return "xs-line";
  if (value <= 24) return "icon";
  return "block";
}

/**
 * Computes a deterministic structural fingerprint independent of exact text,
 * generated class names, DOM position, text-wrapping height variations, or raw
 * HTML equality.
 */
export function computeStructuralFingerprint(
  element: VisualElementEvidence,
  children: VisualElementEvidence[],
  layoutMode: LayoutMode,
): string {
  const props = element.properties;
  const childRoles = children.map((child) => child.role).sort();
  const radius = props["border-radius"] ?? "0px";
  const hasBorder = ["top", "right", "bottom", "left"].some((side) => {
    const w = Number.parseFloat(props[`border-${side}-width`] ?? "0");
    const st = props[`border-${side}-style`] ?? "none";
    return w > 0 && st !== "none" && st !== "hidden";
  });
  const bg = props["background-color"] ?? "";
  const hasBg = Boolean(bg) && bg !== "transparent" && !/^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(bg);
  const parts = [
    element.role,
    element.context?.tag ?? "",
    element.context?.semanticRole ?? "",
    layoutMode,
    INTERACTIVE_ROLES.has(element.role) ? "interactive" : "static",
    hasBg ? "bg" : "nobg",
    hasBorder ? "border" : "noborder",
    hasPositiveValue(radius) ? "rounded" : "square",
    props["box-shadow"] && props["box-shadow"] !== "none" ? "shadow" : "flat",
    `${bucketDim(element.width)}x${bucketHeight(element.height)}`,
    `children:${childRoles.slice(0, 16).join(",")}`,
  ];
  return `fp_${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16)}`;
}

/**
 * Groups structurally similar elements into component candidate families while
 * retaining rare distinct interactive/semantic candidates without assigning
 * final semantic names (reserved for DI-03).
 */
export function buildComponentCandidates(
  elements: VisualElementEvidence[],
  childrenMap: Map<number, VisualElementEvidence[]>,
  layoutModeOf: (element: VisualElementEvidence) => LayoutMode,
): ComponentCandidate[] {
  const fpGroups = new Map<string, VisualElementEvidence[]>();
  for (const element of elements) {
    const ctx = element.context;
    if (!ctx) continue;
    const kids = childrenMap.get(ctx.nodeId) ?? [];
    const fp = computeStructuralFingerprint(element, kids, layoutModeOf(element));
    ctx.fingerprint = fp;
    if (!CANDIDATE_ROLES.has(element.role) && kids.length < 2) continue;
    if (element.role === "canvas" || element.role === "main" || element.role === "body") continue;
    const group = fpGroups.get(fp) ?? [];
    group.push(element);
    fpGroups.set(fp, group);
  }

  const candidates: ComponentCandidate[] = [];
  let candidateIndex = 0;
  for (const [fp, group] of fpGroups) {
    if (candidates.length >= 80) break;
    const root = group[0];
    if (!root?.context) continue;
    if (group.length === 1 && !CANDIDATE_ROLES.has(root.role)) continue;
    candidateIndex += 1;
    const id = `cand-${candidateIndex}`;
    const kids = childrenMap.get(root.context.nodeId) ?? [];
    const descendantRoles = new Set<string>();
    const stack = [...kids];
    while (stack.length > 0 && descendantRoles.size < 24) {
      const node = stack.pop();
      if (!node?.context) continue;
      descendantRoles.add(node.role);
      for (const grand of childrenMap.get(node.context.nodeId) ?? []) stack.push(grand);
    }
    const differences: NonNullable<ComponentCandidate["differences"]> = [];
    const variationNotes = new Set<string>();
    for (const member of group.slice(1, 13)) {
      if (!member.context) continue;
      const diffKeys = diffStyleKeys(root, member);
      if (diffKeys.length > 0) {
        differences.push({ nodeId: member.context.nodeId, diffKeys: diffKeys.slice(0, 16) });
        for (const key of diffKeys.slice(0, 3)) variationNotes.add(`varies:${key}`);
      }
    }
    for (const member of group) {
      if (member.context) member.context.componentCandidateId = id;
    }
    const mode = layoutModeOf(root);
    candidates.push({
      id,
      rootNodeId: root.context.nodeId,
      structuralFingerprint: fp,
      role: root.role,
      tag: root.context.tag,
      childNodeIds: kids.flatMap((c) => (c.context ? [c.context.nodeId] : [])).slice(0, 40),
      childRoles: kids.map((c) => c.role).slice(0, 40),
      repeatCount: group.length,
      representativeNodeIds: group
        .flatMap((m) => (m.context ? [m.context.nodeId] : []))
        .slice(0, 16),
      interactive: INTERACTIVE_ROLES.has(root.role),
      hasIcon: descendantRoles.has("svg") || root.role === "svg",
      hasMedia: descendantRoles.has("img") || descendantRoles.has("media"),
      hasHeading: [...descendantRoles].some((role) => /^h[1-6]$/.test(role)),
      hasAction: [...descendantRoles].some((role) => INTERACTIVE_ROLES.has(role)),
      ...(mode !== "flow" ? { layoutMode: mode } : {}),
      variationNotes: [...variationNotes].slice(0, 16),
      ...(differences.length ? { differences } : {}),
    });
  }
  return candidates;
}
