import { z } from "zod";
import { SCRAPE_LIMITS } from "./limits";
import { designSettingsSchema } from "./request";

export const DESIGN_EVIDENCE_LIMITS = {
  elements: 250,
  scanElements: 5000,
  fonts: 50,
  variables: 100,
  valueChars: 2000,
  selectorChars: 4000,
} as const;

export const DESIGN_DETAILED_EVIDENCE_LIMITS = {
  ...DESIGN_EVIDENCE_LIMITS,
  elements: 500,
  scanElements: 10000,
  fonts: 100,
  variables: 200,
} as const;

export type DesignEvidenceLimits = {
  [Key in keyof typeof DESIGN_EVIDENCE_LIMITS]: number;
};

const visualViewSchema = z.strictObject({
  version: z.union([z.literal(1), z.literal(2)]),
  sourceUrl: z.string().max(4096),
  capturedAt: z.iso.datetime(),
  viewport: z.strictObject({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  elements: z
    .array(
      z.strictObject({
        selector: z.string().min(1).max(DESIGN_EVIDENCE_LIMITS.selectorChars),
        role: z.string().max(40),
        text: z.string().max(120),
        directText: z.string().max(120).optional(),
        elementId: z.string().min(1).max(DESIGN_EVIDENCE_LIMITS.valueChars).optional(),
        context: z
          .strictObject({
            nodeId: z.number().int().positive(),
            parentId: z.number().int().positive().optional(),
            tag: z.string().max(100),
            semanticRole: z.string().max(100).optional(),
            x: z.number(),
            y: z.number(),
            states: z.record(z.string().max(40), z.string().max(40)),
            platformFonts: z
              .array(
                z.strictObject({
                  family: z.string().max(500),
                  postScriptName: z.string().max(500),
                  custom: z.boolean(),
                  glyphCount: z.number().int().nonnegative(),
                }),
              )
              .max(8)
              .optional(),
            declarations: z
              .array(
                z.strictObject({
                  properties: z.record(z.string().max(100), z.string().max(250)),
                  condition: z.string().max(500).optional(),
                  active: z.boolean().optional(),
                  state: z.string().max(40).optional(),
                }),
              )
              .max(24)
              .optional(),
            intrinsicWidth: z.number().positive().optional(),
            intrinsicHeight: z.number().positive().optional(),
            pseudo: z
              .partialRecord(
                z.enum(["before", "after"]),
                z.record(z.string().max(100), z.string().max(DESIGN_EVIDENCE_LIMITS.valueChars)),
              )
              .optional(),
          })
          .optional(),
        width: z.number().positive(),
        height: z.number().positive(),
        properties: z.record(
          z.string().max(100),
          z.string().max(DESIGN_EVIDENCE_LIMITS.valueChars),
        ),
        variables: z
          .record(z.string().regex(/^--[\w-]+$/), z.string().max(DESIGN_EVIDENCE_LIMITS.valueChars))
          .optional(),
      }),
    )
    .max(DESIGN_DETAILED_EVIDENCE_LIMITS.elements),
  fonts: z
    .array(
      z.strictObject({
        family: z.string().max(500),
        weight: z.string().max(100),
        status: z.enum(["unloaded", "loading", "loaded", "error"]),
      }),
    )
    .max(DESIGN_DETAILED_EVIDENCE_LIMITS.fonts),
  limitations: z.array(z.string().max(1000)).max(20),
  colorScheme: z.enum(["auto", "light", "dark"]).optional(),
});

export const visualEvidenceSchema = visualViewSchema
  .extend({
    settings: designSettingsSchema.optional(),
    additionalViews: z
      .array(visualViewSchema)
      .max(SCRAPE_LIMITS.designViews - 1)
      .optional(),
  })
  .superRefine((evidence, ctx) => {
    for (const view of [evidence, ...(evidence.additionalViews ?? [])]) {
      if (view.version !== 2) continue;
      const ids = new Set(
        view.elements.flatMap((element) => (element.context ? [element.context.nodeId] : [])),
      );
      if (
        ids.size !== view.elements.length ||
        view.elements.some((element) => {
          const context = element.context;
          return (
            !context ||
            (context.parentId !== undefined &&
              (!ids.has(context.parentId) || context.parentId >= context.nodeId))
          );
        })
      )
        ctx.addIssue({ code: "custom", message: "Invalid contextual evidence graph" });
    }
  });

export type ValidatedVisualEvidence = z.infer<typeof visualEvidenceSchema>;

/** One measured element from the rendered page. */
export type VisualElementEvidence = ValidatedVisualEvidence["elements"][number];

/**
 * The audited visual evidence shape used by model normalization. The validated
 * schema type is a strict superset of this view, so model builders accept both
 * captured single-view evidence and merged multi-view evidence.
 */
export type VisualEvidence = ValidatedVisualEvidence;

export function parseVisualEvidence(value: unknown): ValidatedVisualEvidence | null {
  const result = visualEvidenceSchema.safeParse(value);
  return result.success ? result.data : null;
}
