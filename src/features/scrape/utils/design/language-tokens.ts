import type { DesignLanguage, ScopedDesignLanguage } from "~/features/scrape/types/design-language";
import {
  type DesignTokenModel,
  MODEL_VERSION,
  type ModelColorToken,
  type ModelComponent,
  type ModelTypeEntry,
} from "~/features/scrape/types/design-model";
import {
  buildDocumentTokenRegistries,
  buildImplementationTokens,
  type ImplementationTokens,
  semanticColorRole,
} from "./implementation-tokens";
import type { PaletteGroupKey } from "./normalize-color";
import { classifyTypeRole, normalizeTypefaces, parsePx } from "./normalize-typography";

const titleCase = (value: string) =>
  value
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

function colorGroup(role: string): PaletteGroupKey {
  if (role.includes("text") || role === "action-label") return "text";
  if (role === "border") return "border";
  if (role.includes("surface") || role === "canvas") return "surface";
  if (role.includes("action") || role === "accent") return "brand";
  return "neutral";
}

function colorsFor(view: ScopedDesignLanguage, registry: ImplementationTokens): ModelColorToken[] {
  return view.aliases.flatMap((alias) => {
    const paint = view.paints.find((paint) => paint.id === alias.paint);
    const token = registry.colorNames.get(alias.id);
    if (!paint || !token) return [];
    const interpreted = view.interpretation?.semanticBindings?.find(
      (binding) => binding.alias === alias.id,
    );
    const role = semanticColorRole(view, alias);
    return [
      {
        name: titleCase(role),
        value: paint.value,
        token,
        role: titleCase(role),
        roleClass: "unknown",
        group: colorGroup(role),
        frequency: 0,
        rationale: "",
        confidence: interpreted ? "inferred" : "observed",
        userAgentDefault: false,
        variableNames: [token],
        selectors: [],
      },
    ];
  });
}

function typographyFor(view: ScopedDesignLanguage): ModelTypeEntry[] {
  return view.typography.map(({ properties, roles }) => ({
    role: classifyTypeRole(
      parsePx(properties["font-size"] ?? ""),
      roles,
      properties["font-family"] ?? "",
    ),
    fontFamily: properties["font-family"] ?? "",
    fontSize: properties["font-size"] ?? "",
    fontSizePx: parsePx(properties["font-size"] ?? ""),
    fontWeight: properties["font-weight"] ?? "",
    lineHeight: properties["line-height"] ?? "",
    letterSpacing: properties["letter-spacing"] ?? "",
    fontStyle: properties["font-style"] ?? "",
    textTransform: properties["text-transform"] ?? "",
    frequency: 0,
    elementRoles: roles,
    sample: "",
    confidence: "observed",
  }));
}

function componentsFor(view: ScopedDesignLanguage): ModelComponent[] {
  return view.components.map((family) => ({
    name: family.role === "cta" ? "Action controls" : titleCase(family.role),
    roles: [family.role],
    purpose: titleCase(family.role),
    sharedCharacteristics: [],
    description: "",
    evidence: "",
    frequency: 0,
    treatmentCount: family.variants.length,
    guidance: [],
    treatments: family.variants.flatMap((variant, index) => {
      const root = variant.parts[0];
      if (!root) return [];
      function propertiesFor(part: typeof root): Record<string, string> {
        const paints = Object.entries(part.paints).flatMap(([property, id]) => {
          const paint = view.paints.find((paint) => paint.id === id);
          return paint ? [[property, paint.value]] : [];
        });
        return {
          ...(part.role === "root" ? family.sharedRootStyles : {}),
          ...part.styles,
          ...Object.fromEntries(paints),
          ...view.typography.find((style) => style.id === part.typography)?.properties,
        };
      }
      const properties = propertiesFor(root);
      const characteristics = variant.parts.flatMap((part, partIndex) =>
        Object.entries(propertiesFor(part))
          .filter(([, value]) => !["none", "normal", "auto", "0px"].includes(value))
          .map(([property, value]) => ({
            label: `${titleCase(part.role)} ${partIndex + 1} / ${titleCase(property)}`,
            value,
          })),
      );
      return [
        {
          label: `Variant ${index + 1}`,
          properties,
          characteristics,
          width: root.dimensions.width,
          height: root.dimensions.height,
          samples: 0,
          selectors: [],
        },
      ];
    }),
  }));
}

function projectView(
  view: ScopedDesignLanguage,
  title: string,
  registry = buildImplementationTokens(view),
): DesignTokenModel {
  const colors = colorsFor(view, registry);
  const typography = typographyFor(view);
  const typefaces = normalizeTypefaces(
    typography.map((entry) => ({ ...entry, selectors: [] })),
    [],
  ).map((face) => ({ ...face, confidence: "observed" as const, uncertainty: null }));
  return {
    version: MODEL_VERSION,
    title,
    essence: view.interpretation?.essence ?? "",
    overview: view.interpretation?.overview ?? "",
    theme: view.appearance === "light" || view.appearance === "dark" ? view.appearance : "unknown",
    sourceUrl: "",
    capturedAt: "",
    viewport: view.viewport,
    baseUnitPx: view.spacingBaseUnit ?? Number.NaN,
    colors,
    typography,
    typefaces,
    spacing: view.spacing.map((token) => ({
      ...token,
      purpose: "Measured spacing",
      valuePx: parsePx(token.value),
      confidence: "observed",
      frequency: 0,
      onScale: false,
    })),
    radii: view.shapes.map((token) => ({
      ...token,
      purpose: "Measured radius",
      valuePx: parsePx(token.value),
      confidence: "observed",
      frequency: 0,
      scope: "",
      pill: token.shape === "pill",
    })),
    elevation: view.shadows.map((token) => ({
      ...token,
      frequency: 0,
      usageNote: "",
      confidence: "observed",
    })),
    borders: view.borders.map((token) => ({ ...token, frequency: 0, confidence: "observed" })),
    surfaces: view.paints
      .filter((paint) =>
        paint.roles.some(
          (role) => role === "surface" || role === "canvas" || role === "elevated-surface",
        ),
      )
      .map((paint, level) => ({
        value: paint.value,
        roles: paint.roles,
        level,
        frequency: 0,
        confidence: "observed",
      })),
    observedComponents: componentsFor(view),
    guidelines: { dos: [], donts: [], limitations: [] },
    limitations: [],
    measurementProvenance: {
      elements: 0,
      colorObservations: 0,
      distinctColorValues: view.paints.length,
      typeStyles: typography.length,
      spacingObservations: 0,
      radiusObservations: 0,
      shadowObservations: 0,
    },
  };
}

/** Transitional adapter for the existing Design Tokens UI; all values resolve from the persisted contract. */
export function projectDesignLanguage(
  language: DesignLanguage,
  title: string,
  settings?: DesignTokenModel["settings"],
  capturedViews?: DesignTokenModel["capturedViews"],
): DesignTokenModel | null {
  const first = language.views[0];
  if (!first) return null;
  const registries = buildDocumentTokenRegistries(language);
  const model = {
    ...projectView(first, title, registries.views[0]),
    language,
    settings,
    capturedViews:
      capturedViews ??
      language.views.map((view) => ({ ...view.viewport, colorScheme: "auto", sourceUrl: "" })),
  };
  if (language.views.length === 1) return model;
  const views = language.views.map((view, index) => {
    const scoped = projectView(view, title, registries.views[index]);
    return {
      id: index + 1,
      label: `${view.viewport.width}x${view.viewport.height}`,
      observedTheme: scoped.theme,
      model: scoped,
    };
  });
  return {
    ...model,
    views,
    colors: views.flatMap((view) => view.model.colors),
    typography: views.flatMap((view) => view.model.typography),
    typefaces: views.flatMap((view) => view.model.typefaces),
    spacing: views.flatMap((view) => view.model.spacing),
    radii: views.flatMap((view) => view.model.radii),
    elevation: views.flatMap((view) => view.model.elevation),
    surfaces: views.flatMap((view) => view.model.surfaces),
    borders: views.flatMap((view) => view.model.borders),
    observedComponents: views.flatMap((view) => view.model.observedComponents),
    language,
  };
}
