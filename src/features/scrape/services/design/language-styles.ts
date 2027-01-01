import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";

export const TYPE_PROPERTIES = [
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "font-style",
  "text-transform",
  "font-feature-settings",
  "font-variation-settings",
];
export const PAINT_PROPERTIES = [
  "background-color",
  "color",
  "fill",
  "stroke",
  ...["top", "right", "bottom", "left"].map((side) => `border-${side}-color`),
];
export const LAYOUT_PROPERTIES = [
  "display",
  "position",
  "box-sizing",
  "max-width",
  "min-width",
  "max-height",
  "min-height",
  "padding",
  "margin",
  "gap",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "flex-direction",
  "flex-wrap",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "align-items",
  "align-self",
  "justify-content",
  "text-align",
  "order",
  "overflow",
  "aspect-ratio",
];
export const OTHER_PROPERTIES = [
  "border-radius",
  "background-image",
  "box-shadow",
  "text-shadow",
  "opacity",
  "backdrop-filter",
  "object-fit",
  "object-position",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  ...["top", "right", "bottom", "left"].flatMap((side) => [
    `border-${side}-width`,
    `border-${side}-style`,
  ]),
];
export const MOTION_PROPERTIES = [
  "transition-property",
  "transition-duration",
  "transition-timing-function",
  "transition-delay",
  "animation-name",
  "animation-duration",
  "animation-timing-function",
  "animation-delay",
  "animation-iteration-count",
  "transform",
];
export const COMPONENT_ROLES = new Set([
  "cta",
  "a",
  "nav",
  "nav-link",
  "input",
  "select",
  "selection",
  "card",
  "dialog",
  "tab",
  "tab-list",
  "tab-panel",
  "menu",
  "menu-item",
  "list",
  "list-item",
  "table",
  "tooltip",
  "status",
  "media",
]);

// CSS resource references and page content are not part of a reusable design language.
export function selectStyles(
  element: VisualElementEvidence,
  names: string[],
): Record<string, string> {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = element.properties[name];
      return value && !/url\s*\(|image-set\s*\(/i.test(value) ? [[name, value]] : [];
    }),
  );
}
export const dimensions = (element: VisualElementEvidence) => ({
  width: element.width,
  height: element.height,
});
export const signature = (data: unknown) => JSON.stringify(data);
