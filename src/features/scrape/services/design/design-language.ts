import type {
  VisualElementEvidence,
  VisualEvidence,
} from "~/features/scrape/types/design-evidence";
import {
  type DesignLanguage,
  type DesignPaintRole,
  designLanguageSchema,
  type ScopedDesignLanguage,
} from "~/features/scrape/types/design-language";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";

import { buildComponents } from "./language-components";
import {
  COMPONENT_ROLES,
  dimensions,
  LAYOUT_PROPERTIES,
  MOTION_PROPERTIES,
  OTHER_PROPERTIES,
  PAINT_PROPERTIES,
  selectStyles,
  signature,
  TYPE_PROPERTIES,
} from "./language-styles";
import { inferObservedAppearance } from "./model-observation";

function paintRole(element: VisualElementEvidence, property: string): DesignPaintRole {
  if (property === "color")
    return element.role === "cta" || element.role === "label" ? "action-label" : "text";
  if (property === "fill") return "icon-fill";
  if (property === "stroke") return "icon-stroke";
  if (property.startsWith("border-")) return "border";
  if (element.role === "canvas") return "canvas";
  if (element.role === "cta") return "action-fill";
  const shadow = element.properties["box-shadow"];
  return shadow && shadow !== "none" && !shadow.includes("inset") ? "elevated-surface" : "surface";
}

function styleRegistries(elements: VisualElementEvidence[]) {
  const paints = new Map<string, ScopedDesignLanguage["paints"][number]>();
  const typography = new Map<string, ScopedDesignLanguage["typography"][number]>();
  const bindings = new Map<
    VisualElementEvidence,
    { paints: Record<string, string>; typography?: string }
  >();
  for (const element of elements) {
    const paintRefs: Record<string, string> = {};
    for (const property of PAINT_PROPERTIES) {
      if ((property === "fill" || property === "stroke") && element.role !== "svg") continue;
      if (
        property === "color" &&
        !(element.directText ?? element.text).trim() &&
        !COMPONENT_ROLES.has(element.role)
      )
        continue;
      if (
        property.startsWith("border-") &&
        (!(Number.parseFloat(element.properties[property.replace("color", "width")] ?? "") > 0) ||
          ["none", "hidden"].includes(element.properties[property.replace("color", "style")] ?? ""))
      )
        continue;
      const normalized = normalizeColor(element.properties[property] ?? "");
      if (!normalized || normalized.isNoOp) continue;
      const role = paintRole(element, property);
      const token = paints.get(normalized.key) ?? {
        id: `paint-${paints.size + 1}`,
        value: normalized.css,
        alpha: normalized.a,
        roles: [],
      };
      if (!token.roles.includes(role)) token.roles.push(role);
      paints.set(normalized.key, token);
      paintRefs[property] = token.id;
    }
    let typeId: string | undefined;
    if (
      (element.directText ?? element.text).trim() ||
      ["input", "selection", "select"].includes(element.role)
    ) {
      const styles = selectStyles(element, TYPE_PROPERTIES);
      if (styles["font-family"] && Number.parseFloat(styles["font-size"] ?? "") > 0) {
        const key = signature(styles);
        const token: ScopedDesignLanguage["typography"][number] = typography.get(key) ?? {
          id: `type-${typography.size + 1}`,
          roles: [],
          properties: styles,
        };
        if (!token.roles.includes(element.role)) token.roles.push(element.role);
        const rendered =
          element.context?.platformFonts
            ?.filter((font) => font.glyphCount > 0)
            .map((font) => font.family)
            .filter(Boolean) ?? [];
        if (rendered.length)
          token.renderedFamilies = [
            ...new Set([...(token.renderedFamilies ?? []), ...rendered]),
          ].slice(0, 8);
        typography.set(key, token);
        typeId = token.id;
      }
    }
    bindings.set(element, { paints: paintRefs, ...(typeId ? { typography: typeId } : {}) });
  }
  const aliases = [...paints.values()].flatMap((paint) =>
    paint.roles.map((role) => ({ id: `${role}-${paint.id}`, role, paint: paint.id })),
  );
  return { paints: [...paints.values()], typography: [...typography.values()], aliases, bindings };
}

/** Collect foreground and ancestor-painted layers without flattening alpha or guessing gradients. */
function paintRelationships(
  elements: VisualElementEvidence[],
  registries: ReturnType<typeof styleRegistries>,
): NonNullable<ScopedDesignLanguage["paintRelationships"]> {
  const byNode = new Map(
    elements.flatMap((element) =>
      element.context ? [[element.context.nodeId, element] as const] : [],
    ),
  );
  const paintById = new Map(registries.paints.map((paint) => [paint.id, paint]));
  const relationships = new Map<
    string,
    NonNullable<ScopedDesignLanguage["paintRelationships"]>[number]
  >();
  for (const element of elements) {
    const foreground = registries.bindings.get(element)?.paints.color;
    if (!foreground || !(element.directText ?? element.text).trim()) continue;
    const layers: string[] = [];
    let current: VisualElementEvidence | undefined = element;
    for (let depth = 0; current && depth < 32 && layers.length < 8; depth++) {
      const background = current.properties["background-image"];
      const opacity = current.properties.opacity;
      if ((background && background !== "none") || (opacity && Number(opacity) !== 1)) break;
      const paintId = registries.bindings.get(current)?.paints["background-color"];
      if (paintId) {
        layers.push(paintId);
        if (paintById.get(paintId)?.alpha === 1) {
          const relationship = { role: element.role, foreground, backgroundLayers: layers };
          relationships.set(signature(relationship), relationship);
          break;
        }
      }
      current = byNode.get(current.context?.parentId ?? -1);
    }
    if (relationships.size >= 100) break;
  }
  return [...relationships.values()];
}

function childGraph(elements: VisualElementEvidence[]) {
  const result = new Map<number, VisualElementEvidence[]>();
  for (const element of elements) {
    const parentId = element.context?.parentId;
    if (parentId === undefined) continue;
    const group = result.get(parentId) ?? [];
    group.push(element);
    result.set(parentId, group);
  }
  for (const group of result.values())
    group.sort((a, b) => (a.context?.nodeId ?? 0) - (b.context?.nodeId ?? 0));
  return result;
}

export function buildScopedLanguage(
  evidence: VisualEvidence,
  model: DesignTokenModel,
): ScopedDesignLanguage {
  const elements = evidence.elements;
  const registries = styleRegistries(elements);
  const children = childGraph(elements);
  const focus = model.settings?.focus;
  const appearance = inferObservedAppearance(evidence);
  const layouts = elements
    .filter(
      (element) =>
        (/(grid|flex)/.test(element.properties.display ?? "") ||
          (element.properties["max-width"] && element.properties["max-width"] !== "none")) &&
        !["cta", "nav-link", "tab"].includes(element.role),
    )
    .slice(0, 40)
    .map((element) => ({
      role: element.role,
      dimensions: dimensions(element),
      styles: selectStyles(element, LAYOUT_PROPERTIES),
      children: (children.get(element.context?.nodeId ?? -1) ?? []).slice(0, 24).flatMap((child) =>
        child.context && element.context
          ? [
              {
                role: child.role,
                dimensions: dimensions(child),
                x: child.context.x - element.context.x,
                y: child.context.y - element.context.y,
              },
            ]
          : [],
      ),
    }));
  const motion = new Map<string, ScopedDesignLanguage["motion"][number]>();
  for (const element of elements) {
    const styles = element.properties;
    if (
      !(
        styles["transition-duration"]?.split(",").some((value) => Number.parseFloat(value) > 0) ||
        (styles["animation-name"] && styles["animation-name"] !== "none") ||
        (styles.transform && styles.transform !== "none")
      )
    )
      continue;
    const declaration = {
      role: element.role,
      declarations: selectStyles(element, MOTION_PROPERTIES),
    };
    motion.set(signature(declaration), declaration);
  }
  return {
    viewport: evidence.viewport,
    ...(Number.isFinite(model.baseUnitPx) && model.baseUnitPx > 0
      ? { spacingBaseUnit: model.baseUnitPx }
      : {}),
    ...(appearance !== "unknown" ? { appearance } : {}),
    paints: registries.paints,
    aliases: registries.aliases,
    paintRelationships: paintRelationships(elements, registries),
    typography: registries.typography,
    spacing: model.spacing.map(({ property, value, roles }) => ({ property, value, roles })),
    shapes: [
      ...new Map(
        model.radii.map(({ value, shape, roles }) => [
          shape === "pill" || shape === "circle"
            ? `${shape}:${roles.join("|")}`
            : `${value}:${shape}:${roles.join("|")}`,
          { value, shape, roles },
        ]),
      ).values(),
    ],
    borders: model.borders.map(({ width, style, color, roles }) => ({
      width,
      style,
      color,
      roles,
    })),
    shadows: model.elevation.map(({ value, roles }) => ({ value, roles })),
    components: focus === "visual-tokens" ? [] : buildComponents(elements, registries, children),
    layouts: focus === "visual-tokens" ? [] : layouts,
    media: elements
      .filter((element) => ["svg", "img", "media"].includes(element.role))
      .slice(0, 40)
      .map((element) => ({
        role: element.role,
        dimensions: dimensions(element),
        styles: selectStyles(element, [...OTHER_PROPERTIES, ...PAINT_PROPERTIES]),
      })),
    motion: [...motion.values()].slice(0, 40),
  };
}

export function assembleLanguage(
  views: ScopedDesignLanguage[],
  model: DesignTokenModel,
): DesignLanguage {
  return designLanguageSchema.parse({
    version: 1,
    views,
    responsive: (model.comparisons ?? [])
      .filter((comparison) => comparison.kind === "responsive")
      .map((comparison) => ({
        role: comparison.role,
        property: comparison.property,
        values: comparison.values.map(({ capture, value }) => ({ view: capture, value })),
      })),
  });
}
