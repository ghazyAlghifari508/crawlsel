import { z } from "zod";

const boundedText = (max = 500) => z.string().max(max);

export const cdpCapabilityStatusSchema = z.enum(["supported", "unsupported", "failed", "deferred"]);
export type CdpCapabilityStatus = z.infer<typeof cdpCapabilityStatusSchema>;

export const cdpCapabilitiesSchema = z.strictObject({
  cdpSession: cdpCapabilityStatusSchema,
  domSnapshot: cdpCapabilityStatusSchema,
  mediaQueries: cdpCapabilityStatusSchema,
  matchedStyles: cdpCapabilityStatusSchema,
  platformFonts: cdpCapabilityStatusSchema,
  accessibility: cdpCapabilityStatusSchema,
  animations: cdpCapabilityStatusSchema,
  forcePseudoState: cdpCapabilityStatusSchema,
});
export type CdpCapabilities = z.infer<typeof cdpCapabilitiesSchema>;

export const readinessReportSchema = z.strictObject({
  domContentLoaded: z.boolean(),
  networkIdleTimedOut: z.boolean(),
  lazyScrollSteps: z.number().int().nonnegative(),
  innerScrollContainersScrolled: z.number().int().nonnegative(),
  mutationWaitMs: z.number().nonnegative(),
  fontsReady: z.boolean(),
  stylesheetsPending: z.number().int().nonnegative(),
  imagesPending: z.number().int().nonnegative(),
  layoutStable: z.boolean(),
  readinessDurationMs: z.number().nonnegative(),
});
export type ReadinessReport = z.infer<typeof readinessReportSchema>;

export const captureFailureCategorySchema = z.enum([
  "navigation-failure",
  "website-unavailable",
  "website-access-restricted",
  "provider-capacity-failure",
  "browser-connection-failure",
  "page-readiness-timeout",
  "optional-inspection-unsupported",
  "evidence-collection-failure",
  "evidence-validation-failure",
  "resource-budget-exceeded",
  "cancellation",
]);
export type CaptureFailureCategory = z.infer<typeof captureFailureCategorySchema>;

export const internalDiagnosticsSchema = z.strictObject({
  schemaVersion: z.literal(2),
  sampling: z.strictObject({
    scannedElements: z.number().int().nonnegative(),
    candidateElements: z.number().int().nonnegative(),
    sampledElements: z.number().int().nonnegative(),
    totalRoleGroups: z.number().int().nonnegative(),
    representedRoles: z.array(boundedText(40)).max(60),
    uniqueTreatmentCount: z.number().int().nonnegative(),
    repeatedSkipped: z.number().int().nonnegative(),
    hiddenSkipped: z.number().int().nonnegative(),
    a11yOnlyCount: z.number().int().nonnegative(),
    offscreenRetained: z.number().int().nonnegative(),
    decorativeIconsRetained: z.number().int().nonnegative(),
    shadowElementsSampled: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  compaction: z.strictObject({
    colorObsRaw: z.number().int().nonnegative(),
    colorObsCompact: z.number().int().nonnegative(),
    typographyObsRaw: z.number().int().nonnegative(),
    typographyObsCompact: z.number().int().nonnegative(),
    duplicateStyleRecordsEliminated: z.number().int().nonnegative(),
    serializedBytes: z.number().int().nonnegative(),
  }),
  capabilities: cdpCapabilitiesSchema,
  readiness: readinessReportSchema,
  validation: z.strictObject({
    valid: z.boolean(),
    issues: z.array(boundedText(300)).max(40),
  }),
  errors: z
    .array(
      z.strictObject({
        stage: boundedText(60),
        category: captureFailureCategorySchema,
        message: boundedText(300),
      }),
    )
    .max(20),
});
export type InternalCaptureDiagnostics = z.infer<typeof internalDiagnosticsSchema>;
