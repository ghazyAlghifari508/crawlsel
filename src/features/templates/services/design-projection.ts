import type {
  PublicTemplateDesignData,
  TemplateDesignData,
  TemplateDesignDataV2,
} from "~/features/templates/types/design-data";
import type {
  TemplateDesignOverviewPresentation,
  TemplateDesignPresentation,
} from "~/features/templates/types/design-presentation";
import type { DesignReviewOverrides } from "~/features/templates/types/design-review";

export interface TemplatePresentationMetadata {
  name?: string;
  shortDescription?: string | null;
  description?: string | null;
}

/**
 * Applies administrator presentation overrides on top of parsed v2 data
 * without mutating the underlying parsed representation or original Markdown.
 */
function applyDesignReviewOverrides(
  data: TemplateDesignDataV2,
  overrides: DesignReviewOverrides | undefined,
): TemplateDesignDataV2 {
  if (!overrides) return data;
  const overview = overrides.overview
    ? { ...(data.overview ?? {}), ...overrides.overview }
    : data.overview;

  const colors = data.colors
    ? {
        ...data.colors,
        entries: data.colors.entries.map((entry) => {
          const ov = overrides.colorOverrides?.find(
            (item) => item.targetId === entry.id && item.status === "active",
          );
          if (!ov) return entry;
          return {
            ...entry,
            ...(ov.displayName ? { name: ov.displayName } : {}),
            ...(ov.role ? { role: ov.role } : {}),
            ...(ov.group ? { group: ov.group } : {}),
            ...(ov.usage ? { usage: ov.usage } : {}),
            ...(ov.resolvedValue ? { resolvedValue: ov.resolvedValue } : {}),
          };
        }),
      }
    : undefined;

  const typography = data.typography
    ? {
        ...data.typography,
        scale: data.typography.scale.map((entry) => {
          const ov = overrides.typographyOverrides?.find(
            (item) => item.targetId === entry.id && item.status === "active",
          );
          if (!ov) return entry;
          return {
            ...entry,
            ...(ov.name ? { name: ov.name } : {}),
            ...(ov.role ? { role: ov.role } : {}),
            ...(ov.usage ? { usage: ov.usage } : {}),
          };
        }),
      }
    : undefined;

  const components = data.components?.map((comp) => {
    const ov = overrides.componentOverrides?.find(
      (item) => item.targetId === comp.id && item.status === "active",
    );
    if (!ov) return comp;
    return {
      ...comp,
      ...(ov.name ? { name: ov.name } : {}),
      ...(ov.description ? { description: ov.description } : {}),
    };
  });

  const conflictWins = new Map<string, string>();
  for (const res of overrides.conflictResolutions ?? []) {
    if (!res.selectedValue) continue;
    const conflict = data.parsing.conflicts.find((c) => c.id === res.conflictId);
    if (conflict) conflictWins.set(conflict.key.toLowerCase(), res.selectedValue);
  }
  const winFor = (name: string) => {
    const lower = name.toLowerCase();
    for (const [k, v] of conflictWins.entries()) {
      if (k === lower || k.endsWith(` ${lower}`)) return v;
    }
    return undefined;
  };

  const spacing = data.spacing
    ? {
        ...data.spacing,
        scale: data.spacing.scale.map((entry) => {
          const ov = overrides.spacingOverrides?.find(
            (item) => item.targetId === entry.id && item.status === "active",
          );
          const win = winFor(entry.name);
          const resolvedValue = ov?.resolvedValue ?? win ?? entry.resolvedValue;
          return {
            ...entry,
            ...(ov?.name ? { name: ov.name } : {}),
            ...(ov?.usage ? { usage: ov.usage } : {}),
            ...(resolvedValue ? { resolvedValue } : {}),
            ...(win ? { hasConflict: false } : {}),
          };
        }),
      }
    : undefined;

  const shapes = data.shapes
    ? {
        ...data.shapes,
        radii: data.shapes.radii.map((entry) => {
          const ov = overrides.shapeOverrides?.find(
            (item) => item.targetId === entry.id && item.status === "active",
          );
          const win = winFor(entry.name);
          const resolvedValue = ov?.resolvedValue ?? win ?? entry.resolvedValue;
          return {
            ...entry,
            ...(ov?.name ? { name: ov.name } : {}),
            ...(ov?.usage ? { usage: ov.usage } : {}),
            ...(resolvedValue ? { resolvedValue } : {}),
            ...(win ? { hasConflict: false } : {}),
          };
        }),
      }
    : undefined;

  const surfaces = data.surfaces
    ? {
        surfaces: data.surfaces.surfaces.map((entry) => {
          const ov = overrides.surfaceOverrides?.find(
            (item) => item.targetId === entry.id && item.status === "active",
          );
          return ov
            ? {
                ...entry,
                ...(ov.name ? { name: ov.name } : {}),
                ...(ov.usage ? { usage: ov.usage } : {}),
              }
            : entry;
        }),
        elevation: data.surfaces.elevation.map((entry) => {
          const ov = overrides.elevationOverrides?.find(
            (item) => item.targetId === entry.id && item.status === "active",
          );
          const win = winFor(entry.name);
          const resolvedValue = ov?.resolvedValue ?? win ?? entry.resolvedValue;
          return {
            ...entry,
            ...(ov?.name ? { name: ov.name } : {}),
            ...(ov?.usage ? { usage: ov.usage } : {}),
            ...(resolvedValue ? { resolvedValue } : {}),
            ...(win ? { hasConflict: false } : {}),
          };
        }),
      }
    : undefined;

  const colorsWithWins = colors
    ? {
        ...colors,
        entries: colors.entries.map((entry) => {
          const win = entry.tokenName ? winFor(entry.tokenName) : undefined;
          return win ? { ...entry, resolvedValue: win, hasConflict: false } : entry;
        }),
      }
    : undefined;

  return {
    ...data,
    ...(overview ? { overview } : {}),
    ...(colorsWithWins ? { colors: colorsWithWins } : {}),
    ...(typography ? { typography } : {}),
    ...(spacing ? { spacing } : {}),
    ...(shapes ? { shapes } : {}),
    ...(surfaces ? { surfaces } : {}),
    ...(components ? { components } : {}),
  };
}

/** Strips internal source associations, diagnostics, and review metadata. */
export function toPublicDesignData(data: TemplateDesignData): PublicTemplateDesignData {
  if (data.schemaVersion === 1) {
    return {
      ...data,
      parsing: {
        parserVersion: data.parsing.parserVersion,
        validatedAt: data.parsing.validatedAt,
        warnings: [],
      },
    };
  }
  const merged = applyDesignReviewOverrides(data, data.review?.overrides);
  const { source: _source, parsing: _parsing, review: _review, ...publicFields } = merged;
  return publicFields;
}

/**
 * Projects v1 or v2 structured design data into the stable TPL-04 visual
 * documentation contract. Falls back to template metadata ONLY when the
 * document lacks overview copy, never fabricating missing design tokens.
 */
export function projectTemplateDesignPresentation(
  data: TemplateDesignData,
  metadata: TemplatePresentationMetadata = {},
): TemplateDesignPresentation {
  if (data.schemaVersion === 1) {
    const hasDocOverview = Boolean(data.visualDirection?.summary);
    const overview: TemplateDesignOverviewPresentation | undefined = hasDocOverview
      ? {
          summary: data.visualDirection?.summary,
          ...(data.visualDirection?.keywords?.length
            ? { personality: data.visualDirection.keywords }
            : {}),
          origin: "document",
        }
      : metadata.name || metadata.shortDescription || metadata.description
        ? {
            ...(metadata.name ? { name: metadata.name } : {}),
            ...(metadata.shortDescription || metadata.description
              ? { summary: metadata.shortDescription ?? metadata.description ?? undefined }
              : {}),
            origin: "template_metadata",
          }
        : undefined;

    return {
      schemaVersion: 1,
      origin: data.provenance.origin,
      ...(overview ? { overview } : {}),
      ...(data.colors?.length
        ? {
            colors: {
              entries: data.colors.map((c, idx) => ({
                id: `color-${idx + 1}`,
                name: c.name,
                authoredValue: c.value,
                ...(c.role ? { role: c.role } : {}),
              })),
            },
          }
        : {}),
      ...(data.typography
        ? {
            typography: {
              fonts: data.typography.fonts.map((f, idx) => ({
                id: `font-${idx + 1}`,
                family: f.family,
                ...(f.fallback ? { fallbacks: [f.fallback] } : {}),
                ...(f.weights ? { weights: f.weights } : {}),
                ...(f.role ? { usage: f.role } : {}),
              })),
              scale: data.typography.scale.map((s, idx) => ({
                id: `type-${idx + 1}`,
                name: s.name,
                fontSize: s.fontSize,
                ...(s.fontFamily ? { fontFamily: s.fontFamily } : {}),
                ...(s.fontWeight ? { fontWeight: s.fontWeight } : {}),
                ...(s.lineHeight ? { lineHeight: s.lineHeight } : {}),
                ...(s.letterSpacing ? { letterSpacing: s.letterSpacing } : {}),
              })),
            },
          }
        : {}),
      ...(data.spacing?.length
        ? {
            spacing: {
              scale: data.spacing.map((s, idx) => ({
                id: `space-${idx + 1}`,
                name: s.name,
                authoredValue: s.value,
                ...(s.role ? { role: s.role } : {}),
              })),
            },
          }
        : {}),
      ...(data.radius?.length
        ? {
            shapes: {
              radii: data.radius.map((r, idx) => ({
                id: `radius-${idx + 1}`,
                name: r.name,
                authoredValue: r.value,
                ...(r.role ? { role: r.role } : {}),
              })),
              borders: [],
            },
          }
        : {}),
      ...(data.components?.length
        ? {
            components: data.components.map((c, idx) => ({
              id: `comp-${idx + 1}`,
              name: c.name,
              ...(c.description ? { description: c.description } : {}),
              ...(c.styles ? { containerProperties: c.styles } : {}),
            })),
          }
        : {}),
      ...(data.guidelines?.length ? { guidelines: data.guidelines } : {}),
    };
  }

  const merged = applyDesignReviewOverrides(data, data.review?.overrides);
  const hidden = new Set(data.review?.overrides?.hiddenSectionKeys ?? []);
  const hasDocOverview = Boolean(merged.overview && Object.keys(merged.overview).length > 0);
  const overview: TemplateDesignOverviewPresentation | undefined = hasDocOverview
    ? {
        ...merged.overview,
        origin: !merged.overview?.name && metadata.name ? "mixed" : "document",
        ...(merged.overview?.name ? {} : metadata.name ? { name: metadata.name } : {}),
      }
    : metadata.name || metadata.shortDescription || metadata.description
      ? {
          ...(metadata.name ? { name: metadata.name } : {}),
          ...(metadata.shortDescription || metadata.description
            ? { summary: metadata.shortDescription ?? metadata.description ?? undefined }
            : {}),
          origin: "template_metadata",
        }
      : undefined;

  return {
    schemaVersion: 2,
    origin: merged.provenance.origin,
    ...(overview && !hidden.has("overview") ? { overview } : {}),
    ...(merged.colors && !hidden.has("colors") ? { colors: merged.colors } : {}),
    ...(merged.typography && !hidden.has("typography") ? { typography: merged.typography } : {}),
    ...(merged.spacing && !hidden.has("spacing") ? { spacing: merged.spacing } : {}),
    ...(merged.shapes && !hidden.has("shapes") ? { shapes: merged.shapes } : {}),
    ...(merged.surfaces && !hidden.has("surfaces") ? { surfaces: merged.surfaces } : {}),
    ...(merged.layout && !hidden.has("layout") ? { layout: merged.layout } : {}),
    ...(merged.components && !hidden.has("components") ? { components: merged.components } : {}),
    ...(merged.motion && !hidden.has("motion") ? { motion: merged.motion } : {}),
    ...(merged.responsive && !hidden.has("responsive") ? { responsive: merged.responsive } : {}),
    ...(merged.artDirection && !hidden.has("artDirection")
      ? { artDirection: merged.artDirection }
      : {}),
    ...(merged.guidelines && !hidden.has("guidelines") ? { guidelines: merged.guidelines } : {}),
    ...(merged.implementationGuidance && !hidden.has("implementationGuidance")
      ? { implementationGuidance: merged.implementationGuidance }
      : {}),
    ...(merged.tokenDefinitions && !hidden.has("tokenDefinitions")
      ? { tokenDefinitions: merged.tokenDefinitions }
      : {}),
  };
}
