import type { DesignPart, ScopedDesignLanguage } from "~/features/scrape/types/design-language";
import {
  clampedShapeRadius,
  type ImplementationTokens,
  safeCssValue,
  slug,
} from "./implementation-tokens";
import { codeFence } from "./md-markdown";
import { label, publicProse, publicTable, section, uniqueBlocks } from "./public-markdown";

const neutral = new Set([
  "none",
  "normal",
  "auto",
  "0px",
  "0s",
  "1",
  "visible",
  "static",
  "stretch",
]);
const construction =
  /^(?:display|position|overflow|flex-|grid-|align-|justify-|gap|row-gap|column-gap|padding|margin|border-|box-shadow|box-sizing|(?:min-|max-)?(?:width|height)|aspect-ratio|opacity|object-|stroke-|text-align|background-image)/;
const isSize = /^(?:min-|max-)?(?:width|height)$/;

export function stylePairs(styles: Record<string, string>, includeDefaults = false): string[][] {
  return Object.entries(styles)
    .filter(
      ([property, value]) =>
        (includeDefaults || !neutral.has(value)) && safeCssValue(property, value),
    )
    .map(([property, value]) => [property, value]);
}

function constructionPairs(styles: Record<string, string>, role: DesignPart["role"]): string[][] {
  const display = styles.display ?? "";
  const flex = display.includes("flex");
  const grid = display.includes("grid");
  return stylePairs(styles).filter(([property, value]) => {
    if (!construction.test(property)) return false;
    if (/^(flex-|align-|justify-)/.test(property) && !flex && !grid) return false;
    if (property.startsWith("grid-") && !grid) return false;
    if (property.startsWith("stroke-") && !role.includes("icon")) return false;
    if (property.startsWith("object-") && role !== "media") return false;
    if (property === "box-sizing" && value === "content-box") return false;
    if (property === "object-fit" && value === "fill") return false;
    if (property === "object-position" && value === "50% 50%") return false;
    return true;
  });
}

function describePart(
  part: DesignPart,
  view: ScopedDesignLanguage,
  registry: ImplementationTokens,
  rootStyles: Record<string, string> = {},
  familyRole = "",
) {
  const styles = { ...rootStyles, ...part.styles };
  const pairs = constructionPairs(styles, part.role);
  for (const [property, value] of stylePairs(styles, true)) {
    if (
      /^(?:padding|border-radius|box-shadow)$/.test(property) &&
      part.role === "root" &&
      !pairs.some(([name]) => name === property)
    )
      pairs.push([property, value]);
  }
  if (
    part.role === "root" &&
    ["cta", "input", "card"].includes(familyRole) &&
    ["top", "right", "bottom", "left"].every((side) => styles[`border-${side}-width`] === "0px")
  )
    pairs.push(["border-width", "0px"]);
  for (const property of ["fill", "stroke"])
    if (part.role.includes("icon") && styles[property] === "none") pairs.push([property, "none"]);
  const radiusIndex = pairs.findIndex(
    ([property, value]) =>
      property === "border-radius" && Boolean(value) && clampedShapeRadius(value ?? "", part.shape),
  );
  if (radiusIndex >= 0)
    pairs.splice(radiusIndex, 1, ["Shape", "Fully rounded by component proportions"]);
  const type = part.typography ? registry.typeNames.get(part.typography) : undefined;
  if (type) pairs.push(["Typography", label(type)]);
  for (const [property, id] of Object.entries(part.paints)) {
    const paint = view.paints.find((entry) => entry.id === id);
    const alias = view.aliases.find(
      (entry) =>
        entry.paint === id &&
        (property === "color"
          ? entry.role === (familyRole === "cta" ? "action-label" : "text")
          : property === "background-color"
            ? entry.role ===
              (familyRole === "cta" && part.role === "root" ? "action-fill" : "surface")
            : property.endsWith("-color")
              ? entry.role === "border"
              : entry.role === `icon-${property}`),
    );
    const name = (alias && registry.colorNames.get(alias.id)) ?? registry.paintNames.get(id);
    if (paint && name && safeCssValue(property, paint.value))
      pairs.push([property, `var(${name}) — ${paint.value}`]);
  }
  for (const declaration of part.declarations ?? []) {
    if (declaration.state || declaration.condition || declaration.active === false) continue;
    for (const [property, value] of stylePairs(declaration.properties, true)) {
      if (isSize.test(property) && !pairs.some(([name]) => name === property))
        pairs.push([property, value]);
    }
  }
  if (part.role.includes("icon") || part.role === "media") {
    const { width, height } = part.dimensions;
    pairs.push([
      "Visual proportions",
      `${Number(width.toFixed(2))} × ${Number(height.toFixed(2))} px`,
    ]);
  }
  for (const [pseudo, properties] of Object.entries(part.pseudo ?? {})) {
    if (!["before", "after", "::before", "::after"].includes(pseudo)) continue;
    for (const [property, value] of stylePairs(properties)) {
      if (property !== "content") pairs.push([`${pseudo} / ${property}`, value]);
    }
  }
  return pairs;
}

function stateRows(part: DesignPart): string[][] {
  return (part.declarations ?? []).flatMap((entry) => {
    if (
      !entry.state ||
      !/^(?:hover|focus|focus-visible|focus-within|active|disabled|checked|selected|expanded)(?:[ ,]+(?:hover|focus|focus-visible|focus-within|active|disabled|checked|selected|expanded))*$/.test(
        entry.state,
      )
    )
      return [];
    const rules = stylePairs(entry.properties, true);
    const condition =
      entry.condition && /^[\w\s():.,%-]+$/.test(entry.condition) ? ` (${entry.condition})` : "";
    return rules.length
      ? [
          [
            label(part.role),
            entry.state + condition,
            rules.map(([property, value]) => `${property}: ${value}`).join("; "),
          ],
        ]
      : [];
  });
}

function variantBlocks(
  variant: ScopedDesignLanguage["components"][number]["variants"][number],
  view: ScopedDesignLanguage,
  registry: ImplementationTokens,
  familyRole: string,
): string[] {
  const partNames = new Map<string, string>();
  const counts = new Map<string, number>();
  const rows = variant.parts.map((part) => {
    const name = label(part.role === "root" ? "container" : part.role);
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    const unique = count > 1 ? `${name} ${count}` : name;
    partNames.set(part.id, unique);
    const properties = describePart(part, view, registry, {}, familyRole);
    return [
      unique,
      part.parent ? (partNames.get(part.parent) ?? "") : "—",
      properties.map(([property, value]) => `${property}: ${value}`).join("; ") || "Content region",
    ];
  });
  const states = variant.parts.flatMap(stateRows);
  const flags = variant.states.flatMap((state) =>
    Object.entries(state)
      .filter(
        ([name, value]) =>
          /^(?:aria-(?:selected|expanded|checked|pressed|disabled)|disabled|checked|selected|hover|focus|active)$/.test(
            name,
          ) && ["true", "false", "mixed"].includes(value),
      )
      .map(([name, value]) => `${name}: ${value}`),
  );
  return [
    publicTable(["Part", "Inside", "Construction and styling"], rows),
    flags.length ? `State attributes: ${[...new Set(flags)].join(", ")}.` : "",
    publicTable(["Part", "Interaction", "Style changes"], states),
  ];
}

function componentExample(
  family: ScopedDesignLanguage["components"][number],
  view: ScopedDesignLanguage,
  registry: ImplementationTokens,
): string {
  if (!["cta", "input", "card"].includes(family.role)) return "";
  const variant = family.variants[0];
  if (!variant) return "";
  const selector = `.design-${slug(family.role)}`;
  const rules = variant.parts.slice(0, 8).flatMap((part, index) => {
    const pairs = describePart(
      part,
      view,
      registry,
      index === 0 ? family.sharedRootStyles : {},
      family.role,
    );
    const type = view.typography.find((style) => style.id === part.typography);
    const styling = new Map(
      [...pairs, ...stylePairs(type?.properties ?? {}, true)].flatMap(([property, value]) => {
        if (
          !property ||
          !value ||
          !/^(?:display|gap|row-gap|column-gap|padding|margin|border-|box-shadow|background-color|color|font-|line-height|letter-spacing|text-transform|align-items|justify-content|(?:min-|max-)?(?:width|height)|fill|stroke)/.test(
            property,
          )
        )
          return [];
        const reference = value.match(/^var\(--[a-z0-9-]+\)/)?.[0];
        return reference || safeCssValue(property, value)
          ? [[property, reference ?? value] as const]
          : [];
      }),
    );
    if (!styling.size) return [];
    const target = index === 0 ? selector : `${selector} .design-${slug(part.role)}-${index}`;
    return [
      [
        `${target} {`,
        ...[...styling].map(([property, value]) => `  ${property}: ${value};`),
        "}",
      ].join("\n"),
    ];
  });
  return rules.length
    ? [
        "Styling example for the first variant. The numbered child classes correspond to the parts in their listed order, starting at zero with the container.",
        codeFence("css", rules.join("\n\n")),
      ].join("\n\n")
    : "";
}
export function componentSections(
  view: ScopedDesignLanguage,
  registry: ImplementationTokens,
  level: number,
): string[] {
  return view.components.map((family) => {
    const common = constructionPairs(family.sharedRootStyles ?? {}, "root").filter(
      ([property, value]) =>
        !(
          property === "border-radius" &&
          family.variants.every((variant) =>
            clampedShapeRadius(value ?? "", variant.parts[0]?.shape),
          )
        ),
    );
    if (
      family.sharedRootStyles?.["border-radius"] &&
      family.variants.every((variant) =>
        clampedShapeRadius(
          family.sharedRootStyles?.["border-radius"] ?? "",
          variant.parts[0]?.shape,
        ),
      )
    )
      common.push(["Shape", "Fully rounded by component proportions"]);
    const shared = common.length ? publicTable(["Shared container property", "Value"], common) : "";
    const description =
      view.interpretation?.families
        ?.filter((entry) => entry.family === family.id && !entry.variant)
        .map((entry) => publicProse(entry.description)) ?? [];
    return section(
      label(family.role),
      [
        ...uniqueBlocks(description),
        shared,
        ...family.variants.map((variant, index) => {
          const guidance =
            view.interpretation?.families
              ?.filter((entry) => entry.family === family.id && entry.variant === variant.id)
              .map((entry) => publicProse(entry.description)) ?? [];
          return family.variants.length > 1
            ? section(
                `Variant ${index + 1}`,
                [...guidance, ...variantBlocks(variant, view, registry, family.role)],
                level + 1,
              )
            : [...guidance, ...variantBlocks(variant, view, registry, family.role)]
                .filter(Boolean)
                .join("\n\n");
        }),
        componentExample(family, view, registry),
        "Keep the part hierarchy and internal alignment. Let content determine size where no size constraint is specified.",
      ],
      level,
    );
  });
}
