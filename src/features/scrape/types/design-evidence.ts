import { z } from "zod";
import {
  accessibilityMetaSchema,
  assetMetaSchema,
  boxModelSchema,
  captureContextSchema,
  colorObservationSchema,
  componentCandidateSchema,
  cssEvidenceSchema,
  documentStructureSchema,
  fontResourceMetaSchema,
  idRefsSchema,
  internalDiagnosticsSchema,
  layoutRelationshipSchema,
  motionObservationsSchema,
  originHintsSchema,
  svgMetaSchema,
  typographyObservationSchema,
  visibilityClassificationSchema,
  visualEvidenceMetaSchema,
} from "./design-evidence-context";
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

const declarationSchema = z.strictObject({
  properties: z.record(z.string().max(100), z.string().max(250)),
  condition: z.string().max(500).optional(),
  active: z.boolean().optional(),
  state: z.string().max(40).optional(),
  origin: z.enum(["author", "inline"]).optional(),
  atRuleType: z.enum(["media", "supports", "container", "layer"]).optional(),
});

const elementContextSchema = z.strictObject({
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
  declarations: z.array(declarationSchema).max(24).optional(),
  intrinsicWidth: z.number().positive().optional(),
  intrinsicHeight: z.number().positive().optional(),
  pseudo: z
    .partialRecord(
      z.enum(["before", "after"]),
      z.record(z.string().max(100), z.string().max(DESIGN_EVIDENCE_LIMITS.valueChars)),
    )
    .optional(),
  // DI-02 additive optional structural & provenance context
  documentOrder: z.number().int().nonnegative().optional(),
  sectionId: z.number().int().positive().optional(),
  layoutContainerId: z.number().int().positive().optional(),
  shadowDepth: z.number().int().nonnegative().optional(),
  visibility: visibilityClassificationSchema.optional(),
  inViewport: z.boolean().optional(),
  decorative: z.boolean().optional(),
  boxModel: boxModelSchema.optional(),
  idRefs: idRefsSchema.optional(),
  accessibility: accessibilityMetaSchema.optional(),
  blendedBackground: z.string().max(300).optional(),
  textColorOpacity: z.number().min(0).max(1).optional(),
  paintOrder: z.number().int().optional(),
  svgMeta: svgMetaSchema.optional(),
  assetMeta: assetMetaSchema.optional(),
  originHints: originHintsSchema.optional(),
  fingerprint: z.string().max(160).optional(),
  correspondenceKey: z.string().max(80).optional(),
  componentCandidateId: z.string().max(80).optional(),
});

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
        context: elementContextSchema.optional(),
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
  // DI-02 additive optional structured evidence (absent on legacy captures)
  captureContext: captureContextSchema.optional(),
  documentStructure: documentStructureSchema.optional(),
  layoutRelationships: z.array(layoutRelationshipSchema).max(120).optional(),
  typographyObservations: z.array(typographyObservationSchema).max(120).optional(),
  fontResources: z
    .array(fontResourceMetaSchema)
    .max(DESIGN_DETAILED_EVIDENCE_LIMITS.fonts)
    .optional(),
  colorObservations: z.array(colorObservationSchema).max(240).optional(),
  motionObservations: motionObservationsSchema.optional(),
  cssEvidence: cssEvidenceSchema.optional(),
  componentCandidates: z.array(componentCandidateSchema).max(80).optional(),
  visualEvidenceMeta: visualEvidenceMetaSchema.optional(),
  internalDiagnostics: internalDiagnosticsSchema.optional(),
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
      ) {
        ctx.addIssue({ code: "custom", message: "Invalid contextual evidence graph" });
      }
      if (view.documentStructure) {
        for (const edge of view.documentStructure.edges) {
          if (!ids.has(edge.from) || !ids.has(edge.to)) {
            ctx.addIssue({ code: "custom", message: "Invalid documentStructure edge reference" });
            break;
          }
        }
      }
      const candidateIds = new Set((view.componentCandidates ?? []).map((c) => c.id));
      for (const element of view.elements) {
        const elCtx = element.context;
        if (!elCtx) continue;
        if (elCtx.sectionId !== undefined && !ids.has(elCtx.sectionId)) {
          ctx.addIssue({ code: "custom", message: "Invalid sectionId reference" });
          break;
        }
        if (elCtx.layoutContainerId !== undefined && !ids.has(elCtx.layoutContainerId)) {
          ctx.addIssue({ code: "custom", message: "Invalid layoutContainerId reference" });
          break;
        }
        if (elCtx.componentCandidateId && !candidateIds.has(elCtx.componentCandidateId)) {
          ctx.addIssue({ code: "custom", message: "Invalid componentCandidateId reference" });
          break;
        }
      }
      if (view.colorObservations?.some((obs) => obs.elementNodeIds.some((id) => !ids.has(id)))) {
        ctx.addIssue({ code: "custom", message: "Invalid colorObservation node reference" });
      }
      if (
        view.typographyObservations?.some((obs) => obs.elementNodeIds.some((id) => !ids.has(id)))
      ) {
        ctx.addIssue({ code: "custom", message: "Invalid typographyObservation node reference" });
      }
      if (
        view.motionObservations?.declared.some((obs) =>
          obs.elementNodeIds.some((id) => !ids.has(id)),
        )
      ) {
        ctx.addIssue({ code: "custom", message: "Invalid motionObservation node reference" });
      }
      if (view.componentCandidates) {
        for (const candidate of view.componentCandidates) {
          if (
            !ids.has(candidate.rootNodeId) ||
            candidate.representativeNodeIds.some((nodeId) => !ids.has(nodeId))
          ) {
            ctx.addIssue({ code: "custom", message: "Invalid componentCandidate node reference" });
            break;
          }
        }
      }
      if (view.layoutRelationships) {
        for (const layout of view.layoutRelationships) {
          if (
            !ids.has(layout.containerId) ||
            layout.childIds.some((childId) => !ids.has(childId))
          ) {
            ctx.addIssue({ code: "custom", message: "Invalid layoutRelationship node reference" });
            break;
          }
        }
      }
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
