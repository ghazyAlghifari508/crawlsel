import { createHash } from "node:crypto";
import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import type { VisibilityClassification } from "~/features/scrape/types/design-evidence-context";
import { COMPACT_DEFAULT_STYLE_VALUES } from "./evidence-constants";

const SECTION_ROLES = new Set(["header", "nav", "main", "section", "article", "aside", "footer"]);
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
const CONTAINER_ROLES = new Set([
  ...SECTION_ROLES,
  "layout",
  "canvas",
  "tab-list",
  "tab-panel",
  "menu",
  "list",
  "table",
  "card",
  "dialog",
]);

function sidePx(properties: Record<string, string>, name: string, clampZero: boolean): number {
  const value = Number.parseFloat(properties[name] ?? "0");
  if (!Number.isFinite(value)) return 0;
  return clampZero ? Math.max(0, value) : value;
}

/**
 * Pure Node-side derivation of box-model geometry, visibility class, viewport
 * intersection, and enclosing section/layout container membership from raw
 * captured elements. Kept separate from in-page evaluation for testability and
 * smaller browser scripts.
 */
export function deriveElementContextMetadata(
  elements: VisualElementEvidence[],
  viewport: { width: number; height: number },
): void {
  const byNodeId = new Map<number, VisualElementEvidence>();
  for (const element of elements) {
    if (element.context) byNodeId.set(element.context.nodeId, element);
  }

  for (const element of elements) {
    const ctx = element.context;
    if (!ctx) continue;
    const props = element.properties;

    const padding: [number, number, number, number] = [
      sidePx(props, "padding-top", true),
      sidePx(props, "padding-right", true),
      sidePx(props, "padding-bottom", true),
      sidePx(props, "padding-left", true),
    ];
    const border: [number, number, number, number] = [
      sidePx(props, "border-top-width", true),
      sidePx(props, "border-right-width", true),
      sidePx(props, "border-bottom-width", true),
      sidePx(props, "border-left-width", true),
    ];
    const margin: [number, number, number, number] = [
      sidePx(props, "margin-top", false),
      sidePx(props, "margin-right", false),
      sidePx(props, "margin-bottom", false),
      sidePx(props, "margin-left", false),
    ];
    const contentWidth = Math.max(
      0,
      element.width - padding[1] - padding[3] - border[1] - border[3],
    );
    const contentHeight = Math.max(
      0,
      element.height - padding[0] - padding[2] - border[0] - border[2],
    );
    ctx.boxModel = {
      content: {
        width: Math.round(contentWidth * 100) / 100,
        height: Math.round(contentHeight * 100) / 100,
      },
      padding,
      border,
      margin,
    };

    ctx.inViewport =
      ctx.x + element.width > 0 &&
      ctx.y + element.height > 0 &&
      ctx.x < viewport.width &&
      ctx.y < viewport.height;

    const visibility: VisibilityClassification = ctx.decorative
      ? "decorative"
      : INTERACTIVE_ROLES.has(element.role)
        ? "interactive"
        : CONTAINER_ROLES.has(element.role)
          ? "structural-container"
          : "meaningful-visual";
    ctx.visibility = visibility;

    let cursor = ctx.parentId !== undefined ? byNodeId.get(ctx.parentId) : undefined;
    let sectionId: number | undefined;
    let layoutContainerId: number | undefined;
    for (let depth = 0; cursor?.context && depth < 64; depth += 1) {
      if (sectionId === undefined && SECTION_ROLES.has(cursor.role)) {
        sectionId = cursor.context.nodeId;
      }
      if (layoutContainerId === undefined && /(flex|grid)/.test(cursor.properties.display ?? "")) {
        layoutContainerId = cursor.context.nodeId;
      }
      if (sectionId !== undefined && layoutContainerId !== undefined) break;
      cursor =
        cursor.context.parentId !== undefined ? byNodeId.get(cursor.context.parentId) : undefined;
    }
    if (sectionId !== undefined) ctx.sectionId = sectionId;
    if (layoutContainerId !== undefined) ctx.layoutContainerId = layoutContainerId;

    // Cross-viewport correspondence key (p2.md §27): independent of viewport coords/size.
    const stableText = (element.directText?.trim() || element.text.trim())
      .replace(/\s+/g, " ")
      .slice(0, 60)
      .toLowerCase();
    const corrInput = element.elementId
      ? `id:${element.elementId}`
      : `${element.role}|${ctx.tag}|${ctx.semanticRole ?? ""}|${stableText}`;
    ctx.correspondenceKey = `ck_${createHash("sha256").update(corrInput).digest("hex").slice(0, 12)}`;
  }
}

/**
 * Strips longhands already captured losslessly in `context.boxModel` and
 * browser-default no-op computed values to curb multi-view JSONB size.
 * Call only AFTER `keepPaintVariables`, `buildStructuralAnalysis`, and `buildCompactObservations`.
 */
export function compactRedundantStyleLonghands(elements: VisualElementEvidence[]): void {
  const redundantBoxKeys = [
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "margin-top",
    "margin-right",
    "margin-bottom",
    "margin-left",
  ];
  const nonTopBorderSides = ["right", "bottom", "left"] as const;
  const svgOnlyKeys = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"];
  const animationKeys = [
    "animation-name",
    "animation-duration",
    "animation-timing-function",
    "animation-delay",
    "animation-iteration-count",
  ];
  const transitionKeys = [
    "transition-property",
    "transition-duration",
    "transition-timing-function",
    "transition-delay",
  ];
  for (const element of elements) {
    const props = element.properties;
    if (element.context?.boxModel) {
      for (const key of redundantBoxKeys) delete props[key];
    }
    if (props["outline-style"] === "none" || props["outline-width"] === "0px") {
      delete props["outline-color"];
      delete props["outline-width"];
      delete props["outline-style"];
    }
    for (const side of nonTopBorderSides) {
      const style = props[`border-${side}-style`];
      const width = props[`border-${side}-width`];
      if (style === "none" || style === "hidden" || width === "0px") {
        delete props[`border-${side}-color`];
        delete props[`border-${side}-width`];
        delete props[`border-${side}-style`];
      }
    }
    if (element.role !== "svg") {
      for (const key of svgOnlyKeys) delete props[key];
    }
    if (props["animation-name"] === "none") {
      for (const key of animationKeys) delete props[key];
    }
    if (
      (props["transition-duration"] === "0s" || !props["transition-duration"]) &&
      (props["transition-delay"] === "0s" || !props["transition-delay"])
    ) {
      for (const key of transitionKeys) delete props[key];
    }
    for (const [key, defaultValue] of Object.entries(COMPACT_DEFAULT_STYLE_VALUES)) {
      if (props[key] === defaultValue) delete props[key];
    }
  }
}
