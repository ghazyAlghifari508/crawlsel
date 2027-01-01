import type { VisualElementEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignPart, ScopedDesignLanguage } from "~/features/scrape/types/design-language";
import { radiusShape } from "~/features/scrape/utils/design/radius-geometry";
import {
  COMPONENT_ROLES,
  dimensions,
  LAYOUT_PROPERTIES,
  OTHER_PROPERTIES,
  selectStyles,
  signature,
} from "./language-styles";

function partRole(
  element: VisualElementEvidence,
  root: VisualElementEvidence,
  siblings: VisualElementEvidence[],
): DesignPart["role"] {
  if (element.role === "svg") {
    const label = siblings.find((sibling) => (sibling.directText ?? sibling.text).trim());
    if (label?.context && element.context)
      return element.context.x < label.context.x ? "leading-icon" : "trailing-icon";
    return "icon";
  }
  if (["img", "media"].includes(element.role)) return "media";
  if (/^h[1-6]$/.test(element.role)) return "heading";
  if (element.context?.tag === "hr" || element.context?.semanticRole === "separator")
    return "separator";
  if (COMPONENT_ROLES.has(element.role)) return "control";
  if ((element.directText ?? element.text).trim())
    return ["cta", "a", "tab", "nav-link"].includes(root.role) ? "label" : "supporting-text";
  return "container";
}

export function buildComponents(
  elements: VisualElementEvidence[],
  registries: {
    bindings: Map<VisualElementEvidence, { paints: Record<string, string>; typography?: string }>;
  },
  children: Map<number, VisualElementEvidence[]>,
): ScopedDesignLanguage["components"] {
  const families = new Map<
    string,
    Map<string, ScopedDesignLanguage["components"][number]["variants"][number]>
  >();
  for (const root of elements) {
    if (!COMPONENT_ROLES.has(root.role)) continue;
    const parts: DesignPart[] = [];
    const visit = (
      element: VisualElementEvidence,
      parent: string | undefined,
      role: DesignPart["role"],
      depth: number,
    ) => {
      if (parts.length >= 24 || depth > 4) return;
      const id = `part-${parts.length + 1}`;
      const binding = registries.bindings.get(element);
      const shape = radiusShape(
        element.properties["border-radius"] ?? "",
        element.width,
        element.height,
      );
      const styles = selectStyles(element, [...LAYOUT_PROPERTIES, ...OTHER_PROPERTIES]);
      if (element.role === "svg") {
        for (const property of ["fill", "stroke"]) {
          if (element.properties[property] === "none") styles[property] = "none";
        }
      }
      parts.push({
        id,
        ...(parent ? { parent } : {}),
        role,
        dimensions: dimensions(element),
        ...(root.context && element.context && parent
          ? {
              position: {
                x: element.context.x - root.context.x,
                y: element.context.y - root.context.y,
              },
            }
          : {}),
        styles,
        paints: binding?.paints ?? {},
        ...(binding?.typography ? { typography: binding.typography } : {}),
        shape,
        ...(element.context?.pseudo ? { pseudo: element.context.pseudo } : {}),
        ...(element.context?.declarations
          ? {
              declarations: element.context.declarations
                .filter(
                  (declaration) =>
                    declaration.state ||
                    declaration.condition ||
                    ["width", "height", "min-width", "min-height", "max-width", "max-height"].some(
                      (property) => declaration.properties[property],
                    ),
                )
                .slice(0, 8),
            }
          : {}),
      });
      const group = children.get(element.context?.nodeId ?? -1) ?? [];
      for (const child of group) {
        const childRole = partRole(child, root, group);
        visit(child, id, childRole, depth + 1);
      }
    };
    visit(root, undefined, "root", 0);
    const key = signature(
      parts.map(({ role, parent, styles, paints, typography, shape, dimensions }) => ({
        role,
        parent,
        styles:
          shape === "pill" || shape === "circle" ? { ...styles, "border-radius": shape } : styles,
        paints,
        typography,
        size: role.includes("icon") || role === "media" ? dimensions : undefined,
      })),
    );
    const variants =
      families.get(root.role) ??
      new Map<string, ScopedDesignLanguage["components"][number]["variants"][number]>();
    families.set(root.role, variants);
    const states = root.context?.states;
    const variant = variants.get(key);
    if (variant) {
      if (
        states &&
        Object.keys(states).length &&
        variant.states.length < 16 &&
        !variant.states.some((state) => signature(state) === signature(states))
      )
        variant.states.push(states);
      continue;
    }
    if (variants.size < 12)
      variants.set(key, {
        id: `variant-${variants.size + 1}`,
        parts,
        states: states && Object.keys(states).length ? [states] : [],
      });
  }
  return [...families].map(([role, variants]) => {
    const treatments = [...variants.values()];
    const common =
      treatments.length > 1
        ? Object.fromEntries(
            Object.entries(treatments[0]?.parts[0]?.styles ?? {}).filter(([property, value]) =>
              treatments.every((treatment) => treatment.parts[0]?.styles[property] === value),
            ),
          )
        : {};
    const sharedRootStyles = Object.keys(common).length ? common : undefined;
    if (sharedRootStyles)
      for (const treatment of treatments) {
        const root = treatment.parts[0];
        if (root)
          root.styles = Object.fromEntries(
            Object.entries(root.styles).filter(([property]) => !Object.hasOwn(common, property)),
          );
      }
    return { id: `family-${role}`, role, sharedRootStyles, variants: treatments };
  });
}
