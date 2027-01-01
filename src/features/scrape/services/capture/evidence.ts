import type { Page } from "playwright";
import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import { parseVisualEvidence } from "~/features/scrape/types/design-evidence";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import { ExtractionError } from "~/lib/errors";

import { collectStyleDeclarations } from "./evidence-declarations";
import { collectEvidenceInPage, type RawEvidence } from "./evidence-page";
import { collectPlatformFonts } from "./platform-fonts";

export const CAPTURE_STYLE_PROPERTIES = [
  "background-color",
  "background-image",
  "color",
  "border-top-color",
  "border-top-width",
  "border-top-style",
  ...["right", "bottom", "left"].flatMap((side) =>
    ["color", "width", "style"].map((property) => `border-${side}-${property}`),
  ),
  "font-feature-settings",
  "font-variation-settings",
  "min-width",
  "min-height",
  "max-height",
  "box-sizing",
  "overflow",
  "position",
  "flex-wrap",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "align-self",
  "order",
  "row-gap",
  "column-gap",
  "object-position",
  "stroke-linecap",
  "stroke-linejoin",
  "animation-delay",
  "animation-iteration-count",
  "transition-delay",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "font-style",
  "text-transform",
  "padding",
  "margin",
  "gap",
  "border-radius",
  "box-shadow",
  "max-width",
  "display",
  "grid-template-columns",
  "flex-direction",
  "justify-content",
  "align-items",
  "text-align",
  "opacity",
  "backdrop-filter",
  "text-shadow",
  "object-fit",
  "aspect-ratio",
  "fill",
  "stroke",
  "stroke-width",
  "transition-property",
  "transition-duration",
  "transition-timing-function",
  "animation-name",
  "animation-duration",
  "animation-timing-function",
  "transform",
];

export interface CollectedEvidence {
  visualEvidence: ValidatedVisualEvidence;
  truncated: boolean;
}

const PAINT_PROPERTIES = ["background-color", "color", "border-top-color"];

// Drops custom properties that no painted colour of the element resolves to.
// Keeping every variable on every element repeated the same values hundreds of
// times and made up most of the persisted evidence.
function keepPaintVariables(element: RawEvidence["elements"][number]): void {
  if (!element.variables) return;
  const painted = new Set<string>();
  for (const property of PAINT_PROPERTIES) {
    const color = normalizeColor(element.properties[property] ?? "");
    if (color && !color.isNoOp) painted.add(color.key);
  }
  const kept = Object.entries(element.variables).filter(([, value]) => {
    const color = normalizeColor(value);
    return color !== null && painted.has(color.key);
  });
  if (kept.length) element.variables = Object.fromEntries(kept);
  else delete element.variables;
}

/**
 * Collects validated computed-style evidence from the current rendered page.
 * The raw browser data passes the strict visual-evidence schema before it can
 * leave the capture boundary.
 */
export async function collectVisualEvidence(
  page: Page,
  limits: DesignEvidenceLimits,
  colorScheme: "auto" | "light" | "dark" = "auto",
): Promise<CollectedEvidence> {
  const raw = await page.evaluate(collectEvidenceInPage, {
    limits,
    properties: CAPTURE_STYLE_PROPERTIES,
  });
  const declarations = await page
    .evaluate(
      collectStyleDeclarations,
      raw.elements.flatMap((element) =>
        element.context ? [{ selector: element.selector, nodeId: element.context.nodeId }] : [],
      ),
    )
    .catch(() => []);
  const declaredById = new Map(declarations.map((entry) => [entry.nodeId, entry.declarations]));
  const platformFonts = await collectPlatformFonts(page, raw.elements);
  for (const element of raw.elements) {
    keepPaintVariables(element);
    if (element.context) {
      element.context.declarations = declaredById.get(element.context.nodeId);
      element.context.platformFonts = platformFonts.get(element.context.nodeId);
    }
  }
  const parsed = parseVisualEvidence({
    version: 2,
    sourceUrl: page.url(),
    capturedAt: new Date().toISOString(),
    viewport: raw.viewport,
    colorScheme,
    elements: raw.elements,
    fonts: raw.fonts,
    limitations: raw.limitations,
  });
  if (!parsed) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Computed-style evidence did not match the validated contract.",
    );
  }
  return { visualEvidence: parsed, truncated: raw.truncated };
}
