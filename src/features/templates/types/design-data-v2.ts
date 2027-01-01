import { z } from "zod";
import { safeHttpUrl } from "~/lib/safe-url";
import {
  artDirectionEntrySchema,
  borderEntrySchema,
  colorGroupSchema,
  componentSpecSchema,
  designGuidelineSchema,
  designOverviewSchema,
  elevationEntrySchema,
  fontFamilyEntrySchema,
  implementationGuidanceSchema,
  layoutItemSchema,
  motionEntrySchema,
  proseText,
  radiusEntrySchema,
  responsiveBreakpointSchema,
  responsiveGuidanceSchema,
  semanticColorEntrySchema,
  spacingEntrySchema,
  surfaceEntrySchema,
  tokenDefinitionSchema,
  typeScaleEntrySchema,
} from "./design-data-tokens";
import {
  designAdminReviewSchema,
  designParsingStateSchema,
  designSourceMetadataSchema,
} from "./design-review";

/**
 * Rich storage contract for parsed/adapted DESIGN.md design intelligence
 * (schemaVersion: 2). Stored privately inside the `design_data` artifact.
 * Public responses strip `source`, `parsing`, and `review`.
 */

const webUrl = z
  .string()
  .max(2_000)
  .refine((raw) => safeHttpUrl(raw) !== null, "Only http(s) URLs are allowed.");

export const templateDesignDataV2Schema = z.strictObject({
  schemaVersion: z.literal(2),
  overview: designOverviewSchema.optional(),
  colors: z
    .strictObject({
      entries: z.array(semanticColorEntrySchema).max(400),
      groups: z.array(colorGroupSchema).max(40).optional(),
    })
    .optional(),
  typography: z
    .strictObject({
      fonts: z.array(fontFamilyEntrySchema).max(40),
      scale: z.array(typeScaleEntrySchema).max(80),
    })
    .optional(),
  spacing: z
    .strictObject({
      baseUnit: z.string().trim().min(1).max(40).optional(),
      scale: z.array(spacingEntrySchema).max(200),
      componentProperties: z.array(spacingEntrySchema).max(200).optional(),
    })
    .optional(),
  shapes: z
    .strictObject({
      radii: z.array(radiusEntrySchema).max(120),
      borders: z.array(borderEntrySchema).max(120),
    })
    .optional(),
  surfaces: z
    .strictObject({
      surfaces: z.array(surfaceEntrySchema).max(80),
      elevation: z.array(elevationEntrySchema).max(60),
    })
    .optional(),
  layout: z.array(layoutItemSchema).max(100).optional(),
  components: z.array(componentSpecSchema).max(120).optional(),
  motion: z
    .strictObject({
      tokens: z.array(motionEntrySchema).max(80),
      guidance: z.array(proseText).max(40).optional(),
    })
    .optional(),
  responsive: z
    .strictObject({
      breakpoints: z.array(responsiveBreakpointSchema).max(40),
      guidance: z.array(responsiveGuidanceSchema).max(60).optional(),
    })
    .optional(),
  artDirection: z
    .strictObject({
      iconography: z.array(artDirectionEntrySchema).max(40),
      imagery: z.array(artDirectionEntrySchema).max(40),
      decorative: z.array(proseText).max(40).optional(),
    })
    .optional(),
  guidelines: z.array(designGuidelineSchema).max(200).optional(),
  implementationGuidance: z.array(implementationGuidanceSchema).max(40).optional(),
  tokenDefinitions: z
    .strictObject({
      css: z.array(tokenDefinitionSchema).max(600),
      tailwindTheme: z.array(tokenDefinitionSchema).max(400),
      json: z.array(tokenDefinitionSchema).max(400),
    })
    .optional(),
  provenance: z.strictObject({
    origin: z.enum(["authored", "parsed", "extraction"]),
    sourceUrl: webUrl.optional(),
    capturedAt: z.iso.datetime().optional(),
    notes: proseText.optional(),
  }),
  source: designSourceMetadataSchema,
  parsing: designParsingStateSchema,
  review: designAdminReviewSchema.optional(),
});

export type TemplateDesignDataV2 = z.infer<typeof templateDesignDataV2Schema>;

/** Sanitized v2 shape with internal parsing diagnostics and review metadata omitted. */
export type PublicTemplateDesignDataV2 = Omit<
  TemplateDesignDataV2,
  "source" | "parsing" | "review"
>;
