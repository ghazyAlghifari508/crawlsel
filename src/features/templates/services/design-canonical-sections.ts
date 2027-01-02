import type { DesignLanguage, ScopedDesignLanguage } from "~/features/scrape/types/design-language";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data-v2";
import { truncate, uniqueId } from "./design-parser/constants";

type LayoutItem = NonNullable<TemplateDesignDataV2["layout"]>[number];
type MotionEntry = NonNullable<TemplateDesignDataV2["motion"]>["tokens"][number];
type ResponsiveGuidance = NonNullable<
  NonNullable<TemplateDesignDataV2["responsive"]>["guidance"]
>[number];
type ArtDirectionEntry = NonNullable<
  NonNullable<TemplateDesignDataV2["artDirection"]>["iconography"]
>[number];
type ComponentSpec = NonNullable<TemplateDesignDataV2["components"]>[number];
type AnatomyRole = NonNullable<ComponentSpec["anatomy"]>[number]["role"];
type TokenCategory = NonNullable<
  TemplateDesignDataV2["tokenDefinitions"]
>["css"][number]["category"];

const ANATOMY_ROLE_MAP: Record<string, AnatomyRole> = {
  root: "container",
  label: "label",
  "leading-icon": "leading-content",
  "trailing-icon": "trailing-content",
  icon: "icon",
  media: "media",
  heading: "heading",
  "supporting-text": "supporting-text",
  control: "control",
  separator: "separator",
  container: "nested-surface",
};

export function mapCanonicalComponents(view: ScopedDesignLanguage): ComponentSpec[] {
  const familyDescriptions = new Map<string, string>();
  for (const interp of view.interpretation?.families ?? []) {
    if (!familyDescriptions.has(interp.family)) {
      familyDescriptions.set(interp.family, truncate(interp.description, 4_000));
    }
  }
  const compIds = new Set<string>();
  return view.components.slice(0, 120).map((family) => {
    const id = uniqueId("comp", family.role, compIds);
    const firstVariant = family.variants[0];
    const description = familyDescriptions.get(family.id);
    return {
      id,
      name: truncate(family.role === "cta" ? "Action controls" : family.role, 120),
      family: truncate(family.role, 120),
      ...(description ? { description } : {}),
      ...(family.sharedRootStyles ? { containerProperties: family.sharedRootStyles } : {}),
      ...(firstVariant
        ? {
            anatomy: firstVariant.parts.slice(0, 40).map((part) => ({
              id: truncate(part.id, 120),
              role: ANATOMY_ROLE_MAP[part.role] ?? "container",
              ...(part.parent ? { parent: truncate(part.parent, 120) } : {}),
              ...(Object.keys(part.styles).length > 0 ? { properties: part.styles } : {}),
            })),
          }
        : {}),
      variants: family.variants.slice(0, 30).map((variant, idx) => ({
        name: `Variant ${idx + 1}`,
        kind: idx === 0 ? ("base" as const) : ("variant" as const),
        ...(variant.parts[0]?.styles ? { properties: variant.parts[0].styles } : {}),
      })),
    };
  });
}

function formatStyleSummary(styles: Record<string, string>, maxPairs = 12): string {
  return Object.entries(styles)
    .slice(0, maxPairs)
    .map(([key, value]) => `${key}: ${value}`)
    .join("; ");
}

export function classifyCanonicalTokenCategory(name: string): TokenCategory {
  const lower = name.toLowerCase();
  if (/^--(?:color|bg|fg|surface|canvas|ink|accent|brand|border-color)/.test(lower)) {
    return "color";
  }
  if (/^--(?:font|text|type|line-height|letter-spacing|tracking|leading)/.test(lower)) {
    return "typography";
  }
  if (/^--(?:space|spacing|gap|padding|margin)/.test(lower)) return "spacing";
  if (/^--(?:radius|rounded|shape)/.test(lower)) return "radius";
  if (/^--(?:border|stroke)/.test(lower)) return "border";
  if (/^--(?:shadow|elev)/.test(lower)) return "shadow";
  if (/^--(?:motion|duration|ease|transition|anim)/.test(lower)) return "motion";
  if (/^--(?:layout|width|max-width|container|grid)/.test(lower)) return "layout";
  return "other";
}

export function mapCanonicalLayouts(view: ScopedDesignLanguage): LayoutItem[] {
  return view.layouts.slice(0, 100).map((item) => {
    const childList = item.children.map((child) => child.role).join(" → ");
    const description = childList ? truncate(`Contains: ${childList}`, 4_000) : undefined;
    const properties: Record<string, string> = {};
    for (const [key, value] of Object.entries(item.styles).slice(0, 30)) {
      properties[truncate(key, 120)] = truncate(value, 1_000);
    }
    return {
      name: truncate(item.role, 120),
      kind: item.role.toLowerCase().includes("nav")
        ? ("navigation" as const)
        : (item.styles.display ?? "").includes("grid")
          ? ("grid" as const)
          : ("container" as const),
      scope: "reusable" as const,
      ...(Object.keys(properties).length > 0 ? { properties } : {}),
      ...(description ? { description } : {}),
    };
  });
}

export function mapCanonicalMotion(view: ScopedDesignLanguage): MotionEntry[] {
  const used = new Set<string>();
  return view.motion.slice(0, 80).flatMap((item) => {
    const entries = Object.entries(item.declarations).filter(([prop]) => prop !== "animation-name");
    if (entries.length === 0) return [];
    const first = entries[0];
    if (!first) return [];
    const [prop, val] = first;
    const kind = prop.includes("duration")
      ? ("duration" as const)
      : prop.includes("timing") || prop.includes("easing")
        ? ("easing" as const)
        : prop.includes("animation")
          ? ("animation" as const)
          : ("transition" as const);
    return [
      {
        id: uniqueId("motion", `${item.role}-${prop}`, used),
        name: truncate(item.role, 120),
        kind,
        property: truncate(prop, 120),
        authoredValue: truncate(
          entries.length > 1 ? formatStyleSummary(item.declarations) : val,
          1_000,
        ),
        isRecommendation: false,
      },
    ];
  });
}

export function mapCanonicalResponsive(language: DesignLanguage): ResponsiveGuidance[] {
  return language.responsive.slice(0, 60).map((entry) => {
    const summary = entry.values
      .map((item) => {
        const view = language.views[item.view - 1];
        const label = view ? `${view.viewport.width}×${view.viewport.height}` : `View ${item.view}`;
        return `${label}: ${item.value}`;
      })
      .join(" → ");
    const lowerRole = entry.role.toLowerCase();
    const category = lowerRole.includes("nav")
      ? ("navigation" as const)
      : lowerRole.includes("grid")
        ? ("grid" as const)
        : entry.property.includes("font")
          ? ("typography" as const)
          : entry.property.includes("gap") || entry.property.includes("padding")
            ? ("spacing" as const)
            : ("general" as const);
    return {
      category,
      text: truncate(`${entry.role} (${entry.property}): ${summary}`, 4_000),
      isRecommendation: false,
    };
  });
}

export function mapCanonicalArtDirection(
  view: ScopedDesignLanguage,
): NonNullable<TemplateDesignDataV2["artDirection"]> | undefined {
  const iconography: ArtDirectionEntry[] = [];
  const imagery: ArtDirectionEntry[] = [];

  for (const media of view.media) {
    const size = `${Number(media.dimensions.width.toFixed(1))}×${Number(media.dimensions.height.toFixed(1))}px`;
    const styles = formatStyleSummary(media.styles, 6);
    const desc = truncate(styles ? `${size} (${styles})` : size, 4_000);
    if (media.role === "svg" && iconography.length < 40) {
      iconography.push({ aspect: "Icon", description: desc });
    } else if (media.role !== "svg" && imagery.length < 40) {
      imagery.push({ aspect: truncate(media.role, 120), description: desc });
    }
  }

  for (const visual of view.interpretation?.artDirection ?? []) {
    if (imagery.length >= 40) break;
    const target = view.media[visual.mediaIndex];
    imagery.push({
      aspect: truncate(target?.role ?? "Visual direction", 120),
      description: truncate(visual.description, 4_000),
    });
  }

  if (iconography.length === 0 && imagery.length === 0) return undefined;
  return { iconography, imagery };
}
