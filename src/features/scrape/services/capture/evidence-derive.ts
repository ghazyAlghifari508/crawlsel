import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import type { VisibilityClassification } from "~/features/scrape/types/design-evidence-context";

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
  }
}
