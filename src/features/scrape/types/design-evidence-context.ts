import { z } from "zod";

export {
  type CaptureFailureCategory,
  type CdpCapabilities,
  type CdpCapabilityStatus,
  captureFailureCategorySchema,
  cdpCapabilitiesSchema,
  cdpCapabilityStatusSchema,
  type InternalCaptureDiagnostics,
  internalDiagnosticsSchema,
  type ReadinessReport,
  readinessReportSchema,
} from "./design-evidence-diagnostics";

const boundedText = (max = 500) => z.string().max(max);
const boxTuple = z.tuple([z.number(), z.number(), z.number(), z.number()]);

export const visibilityClassificationSchema = z.enum([
  "meaningful-visual",
  "structural-container",
  "interactive",
  "decorative",
  "a11y-only",
  "hidden-implementation",
  "insufficient-evidence",
]);
export type VisibilityClassification = z.infer<typeof visibilityClassificationSchema>;

export const boxModelSchema = z.strictObject({
  content: z.strictObject({ width: z.number().nonnegative(), height: z.number().nonnegative() }),
  padding: boxTuple,
  border: boxTuple,
  margin: boxTuple,
});

export const idRefsSchema = z.strictObject({
  for: boundedText(120).optional(),
  ariaControls: z.array(boundedText(120)).max(8).optional(),
  ariaLabelledBy: z.array(boundedText(120)).max(8).optional(),
  ariaDescribedBy: z.array(boundedText(120)).max(8).optional(),
  ariaOwns: z.array(boundedText(120)).max(8).optional(),
});

export const accessibilityMetaSchema = z.strictObject({
  role: boundedText(80).optional(),
  ignored: z.boolean().optional(),
  states: z.record(z.string().max(40), z.string().max(40)).optional(),
});

export const svgMetaSchema = z.strictObject({
  viewBox: boundedText(120).optional(),
  hasFill: z.boolean(),
  hasStroke: z.boolean(),
  strokeWidth: boundedText(40).optional(),
  category: z.enum(["icon", "illustration", "decorative-bg", "definition"]),
  pathCount: z.number().int().nonnegative().optional(),
  repeatedKey: boundedText(160).optional(),
});

export const assetMetaSchema = z.strictObject({
  kind: z.enum(["img", "picture", "video", "canvas", "bg-image"]),
  aspectRatio: z.number().positive().optional(),
  hasSrcset: z.boolean().optional(),
  sizes: boundedText(250).optional(),
  responsiveSelected: z.boolean().optional(),
  loaded: z.boolean().optional(),
  repeated: z.boolean().optional(),
});

export const originHintsSchema = z.strictObject({
  uaDefaultFont: z.boolean().optional(),
  hasInlineStyle: z.boolean().optional(),
  matchedAuthorRuleCount: z.number().int().nonnegative().optional(),
  hasUaRuleOnly: z.boolean().optional(),
});

export const captureContextSchema = z.strictObject({
  requestedViewport: z.strictObject({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  requestedColorScheme: z.enum(["auto", "light", "dark"]),
  observedAppearance: z.enum(["light", "dark", "mixed", "unknown"]).optional(),
  devicePixelRatio: z.number().positive().optional(),
  documentScrollWidth: z.number().nonnegative().optional(),
  documentScrollHeight: z.number().nonnegative().optional(),
  provider: z.enum(["local", "cloudflare", "unknown"]).optional(),
  captureDurationMs: z.number().nonnegative().optional(),
});

export const structureEdgeRelationSchema = z.enum([
  "parent-child",
  "aria-controls",
  "aria-labelledby",
  "aria-describedby",
  "label-for",
  "aria-owns",
]);

export const documentStructureSchema = z.strictObject({
  regions: z
    .array(
      z.strictObject({
        id: z.number().int().positive(),
        role: boundedText(40),
        tag: boundedText(60),
        childIds: z.array(z.number().int().positive()).max(120),
        headingIds: z.array(z.number().int().positive()).max(40),
        elementCount: z.number().int().nonnegative(),
      }),
    )
    .max(60),
  edges: z
    .array(
      z.strictObject({
        from: z.number().int().positive(),
        to: z.number().int().positive(),
        relation: structureEdgeRelationSchema,
      }),
    )
    .max(1200),
});

export const layoutRelationshipSchema = z.strictObject({
  containerId: z.number().int().positive(),
  role: boundedText(40),
  mode: z.enum(["grid", "flex-row", "flex-col", "flow", "positioned"]),
  wrap: boundedText(40).optional(),
  justifyContent: boundedText(60).optional(),
  alignItems: boundedText(60).optional(),
  gap: boundedText(80).optional(),
  rowGap: boundedText(80).optional(),
  columnGap: boundedText(80).optional(),
  authoredGridColumns: boundedText(500).optional(),
  computedGridColumns: boundedText(500).optional(),
  maxWidth: boundedText(80).optional(),
  childCount: z.number().int().nonnegative(),
  observedGapX: z.number().optional(),
  observedGapY: z.number().optional(),
  alignmentObserved: boundedText(60).optional(),
  childIds: z.array(z.number().int().positive()).max(40),
  scope: z.enum(["page", "section", "component"]),
});

export const typographyObservationSchema = z.strictObject({
  familyStack: boundedText(500),
  declaredFamily: boundedText(200),
  renderedFamilies: z.array(boundedText(200)).max(8).optional(),
  fontSize: boundedText(60),
  fontWeight: boundedText(40),
  fontStyle: boundedText(40),
  lineHeight: boundedText(60),
  letterSpacing: boundedText(60),
  textTransform: boundedText(40),
  roles: z.array(boundedText(40)).max(24),
  elementNodeIds: z.array(z.number().int().positive()).max(120),
  count: z.number().int().positive(),
});

export const fontResourceMetaSchema = z.strictObject({
  family: boundedText(500),
  weight: boundedText(100),
  style: boundedText(60).optional(),
  status: z.enum(["unloaded", "loading", "loaded", "error"]),
  stretch: boundedText(60).optional(),
  unicodeRange: boundedText(500).optional(),
  display: boundedText(40).optional(),
});

export const colorObservationSchema = z.strictObject({
  original: boundedText(300),
  normalized: boundedText(300),
  space: boundedText(40),
  alpha: z.number().min(0).max(1),
  inSrgbGamut: z.boolean(),
  propertyCategory: z.enum([
    "foreground",
    "background",
    "border",
    "svg-fill",
    "svg-stroke",
    "gradient-stop",
    "outline",
  ]),
  parentBg: boundedText(300).optional(),
  blendedBg: boundedText(300).optional(),
  viewportKey: boundedText(40),
  themeContext: z.enum(["auto", "light", "dark"]),
  elementNodeIds: z.array(z.number().int().positive()).max(120),
  count: z.number().int().positive(),
});

export const motionObservationsSchema = z.strictObject({
  declared: z
    .array(
      z.strictObject({
        elementNodeIds: z.array(z.number().int().positive()).max(80),
        transitionProperty: boundedText(300).optional(),
        transitionDuration: boundedText(200).optional(),
        transitionTiming: boundedText(300).optional(),
        transitionDelay: boundedText(200).optional(),
        animationName: boundedText(200).optional(),
        animationDuration: boundedText(200).optional(),
        animationTiming: boundedText(200).optional(),
        animationDelay: boundedText(200).optional(),
        animationIteration: boundedText(100).optional(),
        transform: boundedText(500).optional(),
      }),
    )
    .max(60),
  keyframes: z
    .array(
      z.strictObject({
        name: boundedText(160),
        steps: z.array(boundedText(60)).max(24),
        properties: z.array(boundedText(80)).max(24),
      }),
    )
    .max(40),
  activeAnimations: z
    .array(
      z.strictObject({
        name: boundedText(160).optional(),
        playState: boundedText(40),
        type: z.enum(["css-transition", "css-animation", "web-animation"]),
        durationMs: z.number().nonnegative().optional(),
      }),
    )
    .max(40),
  reducedMotionQueries: z.array(boundedText(300)).max(20),
  stateSelectors: z.array(boundedText(300)).max(60),
});

export const cssEvidenceSchema = z.strictObject({
  mediaQueries: z
    .array(
      z.strictObject({
        condition: boundedText(500),
        active: z.boolean(),
        source: z.enum(["cssom", "cdp"]),
      }),
    )
    .max(80),
  customProperties: z
    .array(
      z.strictObject({
        name: z
          .string()
          .regex(/^--[\w-]+$/)
          .max(160),
        declaredValue: boundedText(500),
        resolvedValue: boundedText(500).optional(),
        scope: z.enum(["root", "element", "media"]),
        referenced: z.boolean(),
        referencedByProperties: z.array(boundedText(80)).max(16),
        usedByElementCount: z.number().int().nonnegative(),
        inherited: z.boolean(),
        condition: boundedText(300).optional(),
      }),
    )
    .max(200),
  visitedRules: z.number().int().nonnegative(),
  visitedSheets: z.number().int().nonnegative(),
  crossOriginSheetsSkipped: z.number().int().nonnegative(),
  truncated: z.boolean(),
});

export const componentCandidateSchema = z.strictObject({
  id: boundedText(80),
  rootNodeId: z.number().int().positive(),
  structuralFingerprint: boundedText(160),
  role: boundedText(40),
  tag: boundedText(60),
  childNodeIds: z.array(z.number().int().positive()).max(40),
  childRoles: z.array(boundedText(40)).max(40),
  repeatCount: z.number().int().positive(),
  representativeNodeIds: z.array(z.number().int().positive()).max(16),
  interactive: z.boolean(),
  hasIcon: z.boolean(),
  hasMedia: z.boolean(),
  hasHeading: z.boolean(),
  hasAction: z.boolean(),
  layoutMode: boundedText(40).optional(),
  variationNotes: z.array(boundedText(200)).max(16),
  differences: z
    .array(
      z.strictObject({
        nodeId: z.number().int().positive(),
        diffKeys: z.array(boundedText(80)).max(16),
      }),
    )
    .max(12)
    .optional(),
});

export const visualEvidenceMetaSchema = z.strictObject({
  captured: z.boolean(),
  reason: boundedText(160),
  viewport: z.strictObject({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  colorScheme: z.enum(["auto", "light", "dark"]),
  regions: z
    .array(
      z.strictObject({
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        role: boundedText(40),
        elementNodeId: z.number().int().positive().optional(),
      }),
    )
    .max(16),
  byteLength: z.number().int().nonnegative().optional(),
});
