import { z } from "zod";

const value = z.string().min(1).max(2000);
const id = z.string().min(1).max(80);
const properties = z.record(z.string().max(100), value);
const radiusShapeSchema = z.enum(["pill", "circle", "ellipse", "exact"]);
const dimensions = z.object({ width: z.number().positive(), height: z.number().positive() });

export const designPaintRoleSchema = z.enum([
  "canvas",
  "surface",
  "elevated-surface",
  "action-fill",
  "text",
  "action-label",
  "border",
  "icon-fill",
  "icon-stroke",
]);
export type DesignPaintRole = z.infer<typeof designPaintRoleSchema>;

const paint = z.object({
  id,
  value,
  alpha: z.number().min(0).max(1),
  roles: z.array(designPaintRoleSchema),
});
const alias = z.object({ id, role: designPaintRoleSchema, paint: id });
const typography = z.object({
  id,
  roles: z.array(value),
  properties,
  renderedFamilies: z.array(value).max(8).optional(),
});
const semanticRole = z.enum([
  "primary-action",
  "secondary-action",
  "primary-text",
  "secondary-text",
  "muted-text",
  "accent",
  "surface",
  "border",
]);
export const semanticBindingSchema = z.object({ alias: id, role: semanticRole });
export const familyInterpretationSchema = z.object({
  family: id,
  description: z.string().min(1).max(400),
  variant: id.optional(),
});
const part = z.object({
  id,
  parent: id.optional(),
  role: z.enum([
    "root",
    "label",
    "leading-icon",
    "trailing-icon",
    "icon",
    "media",
    "heading",
    "supporting-text",
    "control",
    "separator",
    "container",
  ]),
  dimensions,
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  styles: properties,
  paints: z.record(z.string().max(100), id),
  typography: id.optional(),
  shape: radiusShapeSchema.optional(),
  pseudo: z.record(z.string(), properties).optional(),
  declarations: z
    .array(
      z.object({
        properties,
        condition: z.string().optional(),
        active: z.boolean().optional(),
        state: z.string().optional(),
      }),
    )
    .optional(),
});
const variant = z.object({
  id,
  parts: z.array(part).min(1).max(24),
  states: z.array(properties).max(16),
});
const component = z.object({
  id,
  role: value,
  sharedRootStyles: properties.optional(),
  variants: z.array(variant).min(1).max(12),
});
const layout = z.object({
  role: value,
  dimensions,
  styles: properties,
  children: z.array(z.object({ role: value, dimensions, x: z.number(), y: z.number() })).max(24),
});
const scopedLanguage = z.object({
  viewport: dimensions,
  spacingBaseUnit: z.number().positive().optional(),
  appearance: z.enum(["light", "dark", "mixed"]).optional(),
  paints: z.array(paint),
  aliases: z.array(alias),
  paintRelationships: z
    .array(z.object({ role: value, foreground: id, backgroundLayers: z.array(id).min(1).max(8) }))
    .max(100)
    .optional(),
  typography: z.array(typography),
  spacing: z.array(z.object({ property: value, value, roles: z.array(value) })),
  shapes: z.array(z.object({ value, shape: radiusShapeSchema.optional(), roles: z.array(value) })),
  borders: z.array(z.object({ width: value, style: value, color: value, roles: z.array(value) })),
  shadows: z.array(z.object({ value, roles: z.array(value) })),
  components: z.array(component),
  layouts: z.array(layout),
  media: z.array(z.object({ role: value, dimensions, styles: properties })),
  motion: z.array(z.object({ role: value, declarations: properties })),
  interpretation: z
    .object({
      essence: value.optional(),
      overview: value.optional(),
      identity: value.optional(),
      principles: z.array(value),
      recommendations: z.array(value),
      componentPatterns: z.array(z.object({ name: value, description: value })),
      semanticBindings: z.array(semanticBindingSchema).max(20).optional(),
      families: z.array(familyInterpretationSchema).max(12).optional(),
      artDirection: z
        .array(
          z.object({
            mediaIndex: z.number().int().nonnegative(),
            description: z.string().min(1).max(400),
          }),
        )
        .max(4)
        .optional(),
    })
    .optional(),
});

export const designLanguageSchema = z
  .object({
    version: z.literal(1),
    views: z.array(scopedLanguage).min(1).max(4),
    responsive: z.array(
      z.object({
        role: value,
        property: value,
        values: z.array(z.object({ view: z.number().int().positive(), value })).min(2),
      }),
    ),
  })
  .superRefine((language, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    for (const view of language.views) {
      const paints = new Set(view.paints.map((paint) => paint.id));
      const styles = new Set(view.typography.map((style) => style.id));
      if (paints.size !== view.paints.length || styles.size !== view.typography.length)
        fail("Duplicate token identifier");
      for (const relationship of view.paintRelationships ?? []) {
        if (
          !paints.has(relationship.foreground) ||
          relationship.backgroundLayers.some((layer) => !paints.has(layer)) ||
          !view.paints.some(
            (paint) => paint.id === relationship.backgroundLayers.at(-1) && paint.alpha === 1,
          )
        )
          fail("Invalid foreground/surface relationship");
      }
      const aliasIds = new Set<string>();
      for (const alias of view.aliases) {
        if (
          aliasIds.has(alias.id) ||
          !view.paints.some((paint) => paint.id === alias.paint && paint.roles.includes(alias.role))
        )
          fail("Invalid paint alias");
        aliasIds.add(alias.id);
      }
      for (const binding of view.interpretation?.semanticBindings ?? []) {
        const alias = view.aliases.find((alias) => alias.id === binding.alias);
        if (!alias || !supportsSemanticRole(alias.role, binding.role))
          fail("Unsupported semantic binding");
      }
      for (const interpretation of view.interpretation?.families ?? []) {
        const family = view.components.find((family) => family.id === interpretation.family);
        if (
          !family ||
          (interpretation.variant &&
            !family.variants.some((variant) => variant.id === interpretation.variant))
        )
          fail("Unknown component interpretation target");
      }
      for (const visual of view.interpretation?.artDirection ?? []) {
        if (!view.media[visual.mediaIndex]) fail("Unresolved visual interpretation region");
      }
      const families = new Set<string>();
      for (const family of view.components) {
        if (families.has(family.id)) fail("Duplicate component family");
        families.add(family.id);
        const variants = new Set<string>();
        for (const variant of family.variants) {
          if (variants.has(variant.id)) fail("Duplicate component variant");
          variants.add(variant.id);
          const parts = new Set<string>();
          for (const [index, part] of variant.parts.entries()) {
            if (
              parts.has(part.id) ||
              (index === 0
                ? part.role !== "root" || part.parent !== undefined
                : part.role === "root" || !part.parent || !parts.has(part.parent))
            )
              fail("Invalid component anatomy");
            if (
              Object.values(part.paints).some((paint) => !paints.has(paint)) ||
              (part.typography && !styles.has(part.typography))
            )
              fail("Unresolved component token");
            parts.add(part.id);
          }
        }
      }
    }
    for (const comparison of language.responsive) {
      if (comparison.values.some((entry) => entry.view > language.views.length))
        fail("Unresolved responsive view");
    }
  });

export type DesignLanguage = z.infer<typeof designLanguageSchema>;
export type ScopedDesignLanguage = DesignLanguage["views"][number];
export type DesignPart =
  ScopedDesignLanguage["components"][number]["variants"][number]["parts"][number];

export function supportsSemanticRole(
  source: DesignPaintRole,
  target: z.infer<typeof semanticRole>,
): boolean {
  if (target === "primary-action" || target === "secondary-action") return source === "action-fill";
  if (target === "primary-text" || target === "secondary-text" || target === "muted-text")
    return source === "text";
  if (target === "border") return source === "border";
  if (target === "surface")
    return source === "canvas" || source === "surface" || source === "elevated-surface";
  return source === "action-fill" || source === "icon-fill" || source === "icon-stroke";
}
