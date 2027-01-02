import type { VisualEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignComparison } from "~/features/scrape/types/design-model";
import { COMPACT_DEFAULT_STYLE_VALUES } from "../capture/evidence-constants";

export const SEMANTIC_PROPERTIES: Record<string, string> = {
  "background-color": "Background",
  "border-top-width": "Border width",
  "border-top-color": "Border color",
  "border-top-style": "Border style",
  "border-right-width": "Right border width",
  "border-right-color": "Right border color",
  "border-right-style": "Right border style",
  "border-bottom-width": "Bottom border width",
  "border-bottom-color": "Bottom border color",
  "border-bottom-style": "Bottom border style",
  "border-left-width": "Left border width",
  "border-left-color": "Left border color",
  "border-left-style": "Left border style",
  margin: "Outer spacing",
  color: "Text color",
  "font-family": "Font family",
  "font-size": "Type size",
  "font-weight": "Weight",
  "line-height": "Line height",
  "letter-spacing": "Tracking",
  padding: "Internal spacing",
  gap: "Gap",
  "border-radius": "Corner radius",
  "max-width": "Maximum content width",
  display: "Layout mode",
  position: "Positioning",
  opacity: "Opacity",
  overflow: "Overflow",
  "aspect-ratio": "Aspect ratio",
  "grid-template-columns": "Grid tracks",
  "flex-direction": "Flex direction",
  "align-items": "Cross-axis alignment",
  "justify-content": "Main-axis alignment",
  "text-transform": "Text transform",
  "font-style": "Font style",
  "box-shadow": "Elevation",
  "row-gap": "Row gap",
  "column-gap": "Column gap",
  "flex-wrap": "Wrapping",
  "object-fit": "Media fit",
  "object-position": "Media positioning",
  order: "Order",
  "min-width": "Minimum width",
  "min-height": "Minimum height",
  "max-height": "Maximum height",
};

export function compareCaptures(views: VisualEvidence[]): DesignComparison[] {
  const comparisons: DesignComparison[] = [];
  for (const [leftIndex, left] of views.entries()) {
    for (const [rightIndex, right] of views.entries()) {
      if (rightIndex <= leftIndex || left.sourceUrl !== right.sourceUrl) continue;
      const sameViewport =
        left.viewport.width === right.viewport.width &&
        left.viewport.height === right.viewport.height;
      const samePreference = (left.colorScheme ?? "auto") === (right.colorScheme ?? "auto");
      if (sameViewport === samePreference) continue;
      const kind = sameViewport ? "theme" : "responsive";
      for (const [elementIndex, element] of left.elements.entries()) {
        if (
          (!element.context &&
            !element.text.trim() &&
            element.role !== "canvas" &&
            !(element.role === "input" && element.elementId?.trim())) ||
          (!element.context && element.role === "element")
        )
          continue;
        if (!element.text.trim() && element.role === "input") {
          const id = element.elementId;
          if (
            left.elements.filter((entry) => entry.elementId === id).length !== 1 ||
            right.elements.filter((entry) => entry.elementId === id).length !== 1
          )
            continue;
        }
        const stableId =
          element.elementId &&
          left.elements.filter((entry) => entry.elementId === element.elementId).length === 1 &&
          right.elements.filter((entry) => entry.elementId === element.elementId).length === 1
            ? element.elementId
            : undefined;
        const corrKey = element.context?.correspondenceKey;
        const stableCorr =
          !stableId &&
          corrKey &&
          left.elements.filter((entry) => entry.context?.correspondenceKey === corrKey).length ===
            1 &&
          right.elements.filter((entry) => entry.context?.correspondenceKey === corrKey).length ===
            1
            ? corrKey
            : undefined;
        const matches = right.elements.filter(
          (candidate) =>
            (stableId
              ? candidate.elementId === stableId
              : stableCorr
                ? candidate.context?.correspondenceKey === stableCorr
                : candidate.selector === element.selector) &&
            candidate.role === element.role &&
            (element.role !== "input" ||
              !!element.text.trim() ||
              candidate.elementId === element.elementId) &&
            candidate.text === element.text,
        );
        if (matches.length !== 1) continue;
        const match = matches[0];
        if (!match) continue;
        const compactedPair =
          left.version === 2 &&
          right.version === 2 &&
          Boolean(left.captureContext && right.captureContext);
        for (const property of Object.keys(SEMANTIC_PROPERTIES)) {
          const rawA = element.properties[property]?.trim();
          const rawB = match.properties[property]?.trim();
          if (!rawA && !rawB) continue;
          const fallback = compactedPair ? COMPACT_DEFAULT_STYLE_VALUES[property] : undefined;
          const a = rawA ?? fallback;
          const b = rawB ?? fallback;
          if (!a || !b || a === b) continue;
          const entry: DesignComparison = {
            kind,
            role: element.role,
            property,
            values: [
              { capture: leftIndex + 1, value: a },
              { capture: rightIndex + 1, value: b },
            ],
            provenance: [
              { capture: leftIndex + 1, element: elementIndex },
              {
                capture: rightIndex + 1,
                element: right.elements.indexOf(match),
              },
            ],
            confidence: "observed",
          };
          const existing = comparisons.find(
            (candidate) =>
              candidate.kind === kind &&
              candidate.role === entry.role &&
              candidate.property === property &&
              JSON.stringify(candidate.values) === JSON.stringify(entry.values),
          );
          if (existing) existing.provenance.push(...entry.provenance);
          else comparisons.push(entry);
        }
      }
    }
  }
  return comparisons;
}
