import type { ScopedDesignLanguage } from "~/features/scrape/types/design-language";
import {
  clampedShapeRadius,
  type ImplementationTokens,
  safeCssValue,
  semanticColorRole,
} from "./implementation-tokens";
import { stylePairs } from "./public-components";
import { label, publicProse, publicTable, uniqueBlocks } from "./public-markdown";

const roles = (values: string[]) => [...new Set(values.map(label))].join(", ");
const usage = (view: ScopedDesignLanguage, registry: ImplementationTokens) =>
  view.aliases.flatMap((alias) => {
    const paint = view.paints.find((entry) => entry.id === alias.paint);
    const name = registry.colorNames.get(alias.id);
    const primitive = registry.paintNames.get(alias.paint);
    if (!paint || !name || !primitive) return [];
    const role = semanticColorRole(view, alias);
    return [[name, paint.value, label(role), primitive]];
  });

export function colorBlocks(view: ScopedDesignLanguage, registry: ImplementationTokens): string[] {
  const relationships = (view.paintRelationships ?? []).flatMap((relationship) => {
    const foreground = registry.paintNames.get(relationship.foreground);
    const layers = relationship.backgroundLayers.map((layer) => registry.paintNames.get(layer));
    return foreground && layers.every(Boolean)
      ? [[label(relationship.role), foreground, layers.join(" over ")]]
      : [];
  });
  return [
    publicTable(["Semantic token", "Color", "Use", "Palette reference"], usage(view, registry)),
    publicTable(["Content", "Foreground", "Surface layers (nearest first)"], relationships),
  ];
}

export function typographyBlocks(
  view: ScopedDesignLanguage,
  registry: ImplementationTokens,
): string[] {
  return [
    publicTable(
      [
        "Style",
        "Use",
        "Typeface stack",
        "Size / line height",
        "Weight / style",
        "Tracking / transform",
        "Font settings",
      ],
      view.typography.map((style) => {
        const get = (property: string) => {
          const value = style.properties[property];
          return value && safeCssValue(property, value) ? value : "";
        };
        return [
          label(registry.typeNames.get(style.id) ?? ""),
          roles(style.roles),
          get("font-family"),
          [get("font-size"), get("line-height")].filter(Boolean).join(" / "),
          [get("font-weight"), get("font-style")].filter(Boolean).join(" / "),
          [get("letter-spacing"), get("text-transform")].filter(Boolean).join(" / "),
          [get("font-feature-settings"), get("font-variation-settings")]
            .filter(Boolean)
            .join(" / "),
        ];
      }),
    ),
    view.typography.length
      ? "Apply each type style as a complete combination to preserve the relationship between hierarchy and reading rhythm."
      : "",
  ];
}

export function foundationBlocks(view: ScopedDesignLanguage): Record<string, string[]> {
  return {
    "Spacing & Density": [
      view.spacingBaseUnit && view.spacingBaseUnit > 1
        ? `Use the ${view.spacingBaseUnit}px spacing unit as a starting point for repeated groups; retain the component-specific intervals below.`
        : "",
      publicTable(
        ["Property", "Value", "Use"],
        view.spacing
          .filter((token) => safeCssValue(token.property, token.value))
          .map((token) => [token.property, token.value, roles(token.roles)]),
      ),
    ],
    "Shapes & Borders": [
      publicTable(
        ["Radius", "Shape", "Use"],
        view.shapes
          .filter((shape) => safeCssValue("border-radius", shape.value))
          .map((shape) => [
            clampedShapeRadius(shape.value, shape.shape)
              ? "Fully rounded by component proportions"
              : shape.value,
            shape.shape ? label(shape.shape) : "Corner",
            roles(shape.roles),
          ]),
      ),
      publicTable(
        ["Width", "Style", "Color", "Use"],
        view.borders
          .filter(
            (border) =>
              safeCssValue("border-width", border.width) &&
              safeCssValue("border-style", border.style) &&
              safeCssValue("border-color", border.color),
          )
          .map((border) => [border.width, border.style, border.color, roles(border.roles)]),
      ),
    ],
    "Surfaces & Elevation": [
      publicTable(
        ["Surface purpose", "Color"],
        view.paints
          .filter(
            (paint) =>
              paint.roles.some((role) =>
                ["canvas", "surface", "elevated-surface"].includes(role),
              ) && safeCssValue("color", paint.value),
          )
          .map((paint) => [
            roles(
              paint.roles.filter((role) =>
                ["canvas", "surface", "elevated-surface"].includes(role),
              ),
            ),
            paint.value,
          ]),
      ),
      publicTable(
        ["Shadow", "Use"],
        view.shadows
          .filter((shadow) => safeCssValue("box-shadow", shadow.value))
          .map((shadow) => [shadow.value, roles(shadow.roles)]),
      ),
    ],
    "Layout System": [
      publicTable(
        ["Region", "Arrangement and constraints", "Content"],
        uniqueRows(
          view.layouts.map((layout) => [
            label(layout.role),
            stylePairs(layout.styles)
              .filter(
                ([property, value]) =>
                  property !== "grid-template-columns" &&
                  !(
                    /^(flex-|align-|justify-)/.test(property) &&
                    !/flex/.test(layout.styles.display ?? "")
                  ) &&
                  !["order", "box-sizing"].includes(property) &&
                  value !== "0",
              )
              .map(([property, value]) => `${property}: ${value}`)
              .join("; "),
            layout.children.map((child) => label(child.role)).join(" → "),
          ]),
        ),
      ),
      view.layouts.length
        ? "Preserve grouping, alignment and content relationships as the available width changes. Adapt containers to the application's content."
        : "",
    ],
    Iconography: [
      publicTable(
        ["Size (px)", "Treatment"],
        uniqueRows(
          view.media
            .filter((media) => media.role === "svg")
            .map((media) => [
              `${Number(media.dimensions.width.toFixed(2))} × ${Number(media.dimensions.height.toFixed(2))}`,
              stylePairs(media.styles)
                .filter(([property]) => /^(?:fill|stroke|color)/.test(property))
                .map(([property, value]) => `${property}: ${value}`)
                .join("; "),
            ]),
        ),
      ),
    ],
    "Imagery & Art Direction": [
      ...uniqueBlocks(
        (view.interpretation?.artDirection ?? []).map((entry) => publicProse(entry.description)),
      ),
      publicTable(
        ["Medium", "Proportions (px)", "Treatment"],
        uniqueRows(
          view.media
            .filter((media) => media.role !== "svg")
            .map((media) => [
              label(media.role),
              `${Number(media.dimensions.width.toFixed(2))} × ${Number(media.dimensions.height.toFixed(2))}`,
              stylePairs(media.styles)
                .filter(([property]) =>
                  /^(?:object-|aspect-ratio|border-radius|background-image)/.test(property),
                )
                .map(([property, value]) => `${property}: ${value}`)
                .join("; "),
            ]),
        ),
      ),
    ],
    "Motion & Interaction": [
      publicTable(
        ["Component", "Motion styling"],
        uniqueRows(
          view.motion
            .map((motion) => [
              label(motion.role),
              stylePairs(motion.declarations)
                .filter(([property]) => property !== "animation-name")
                .map(([property, value]) => `${property}: ${value}`)
                .join("; "),
            ])
            .filter((row) => row[1]),
        ),
      ),
      view.motion.length
        ? "For implementation, respect reduced-motion preferences and keep interaction feedback accessible."
        : "",
    ],
  };
}

function uniqueRows(rows: string[][]): string[][] {
  return [...new Map(rows.map((row) => [JSON.stringify(row), row])).values()];
}
