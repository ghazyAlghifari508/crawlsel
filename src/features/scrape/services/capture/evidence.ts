import type { Page } from "playwright";
import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import { parseVisualEvidence } from "~/features/scrape/types/design-evidence";
import type {
  CaptureFailureCategory,
  ReadinessReport,
} from "~/features/scrape/types/design-evidence-context";
import { normalizeColor } from "~/features/scrape/utils/design/color-parse";
import { ExtractionError } from "~/lib/errors";

import { collectCdpEvidence } from "./cdp-snapshot";
import {
  CAPTURE_STYLE_PROPERTIES,
  DECLARATION_PROPERTIES,
  type RawEvidence,
  SELECTOR_ROLES,
  STRUCTURAL_ROLES,
} from "./evidence-constants";
import {
  type CollectedStyleDeclarationsResult,
  collectStyleDeclarations,
} from "./evidence-declarations";
import { compactRedundantStyleLonghands, deriveElementContextMetadata } from "./evidence-derive";
import { buildCompactObservations } from "./evidence-observations";
import { collectEvidenceInPage } from "./evidence-page";
import { collectElementExtrasInPage, collectPageRuntimeMeta } from "./evidence-page-meta";
import { buildStructuralAnalysis } from "./evidence-structure";
import {
  CAPTURE_VIEW_MAX_BYTES,
  classifyCaptureFailureCategory,
  compactEvidenceToBudget,
} from "./evidence-validate";

export interface CollectedEvidence {
  visualEvidence: ValidatedVisualEvidence;
  truncated: boolean;
}

export interface CollectVisualEvidenceOptions {
  provider?: "local" | "cloudflare" | "unknown";
  readiness?: Partial<ReadinessReport>;
  disableCdp?: boolean;
}

// Covers all painted properties across all 4 border sides, SVG fill/stroke, and outlines (RC-04).
const PAINT_PROPERTIES = [
  "background-color",
  "color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "fill",
  "stroke",
  "outline-color",
];

// Keeps only custom properties resolving to a colour this element actually paints.
function keepPaintVariables(element: RawEvidence["elements"][number]): void {
  if (!element.variables) return;
  const painted = new Set<string>();
  for (const property of PAINT_PROPERTIES) {
    if ((property === "fill" || property === "stroke") && element.role !== "svg") continue;
    if (property.startsWith("border-")) {
      const width = Number.parseFloat(
        element.properties[property.replace("color", "width")] ?? "0",
      );
      const style = element.properties[property.replace("color", "style")] ?? "none";
      if (!(width > 0) || style === "none" || style === "hidden") continue;
    }
    if (property === "outline-color") {
      const width = Number.parseFloat(element.properties["outline-width"] ?? "0");
      const style = element.properties["outline-style"] ?? "none";
      if (!(width > 0) || style === "none" || style === "hidden") continue;
    }
    const color = normalizeColor(element.properties[property] ?? "");
    if (color && !color.isNoOp) painted.add(color.key);
  }
  const kept = Object.entries(element.variables).filter(([, value]) => {
    const color = normalizeColor(value);
    return color !== null && painted.has(color.key);
  });
  if (kept.length) element.variables = Object.fromEntries(kept);
  else delete element.variables;
}

const EMPTY_CSSOM: CollectedStyleDeclarationsResult = {
  elements: [],
  mediaQueries: [],
  keyframes: [],
  reducedMotionQueries: [],
  customProperties: [],
  stateSelectors: [],
  visitedRules: 0,
  visitedSheets: 0,
  crossOriginSheetsSkipped: 0,
  truncated: false,
};

/**
 * Collects validated, context-rich structural and computed-style evidence from
 * the rendered page. Optional CDP inspection is capability-gated and never
 * fails valid baseline extractions.
 */
export async function collectVisualEvidence(
  page: Page,
  limits: DesignEvidenceLimits,
  colorScheme: "auto" | "light" | "dark" = "auto",
  options: CollectVisualEvidenceOptions = {},
): Promise<CollectedEvidence> {
  const startedAt = Date.now();
  const diagErrors: { stage: string; category: CaptureFailureCategory; message: string }[] = [];
  const raw = await page.evaluate(collectEvidenceInPage, {
    limits,
    properties: CAPTURE_STYLE_PROPERTIES,
    selectorRoles: SELECTOR_ROLES,
    structuralRoleList: STRUCTURAL_ROLES,
  });
  const runtimeMeta = await page.evaluate(collectPageRuntimeMeta, { limits });
  const extras = await page
    .evaluate(collectElementExtrasInPage, {
      targets: raw.elements.flatMap((element) =>
        element.context
          ? [{ nodeId: element.context.nodeId, selector: element.selector, role: element.role }]
          : [],
      ),
      valueChars: limits.valueChars,
      maxVariables: limits.variables,
    })
    .catch(() => []);
  const extrasById = new Map(extras.map((entry) => [entry.nodeId, entry]));
  for (const element of raw.elements) {
    const ctx = element.context;
    if (!ctx) continue;
    const extra = extrasById.get(ctx.nodeId);
    if (!extra) continue;
    ctx.states = extra.states;
    if (Object.keys(extra.variables).length) element.variables = extra.variables;
    if (extra.idRefs) ctx.idRefs = extra.idRefs;
    if (extra.svgMeta) ctx.svgMeta = extra.svgMeta;
    if (extra.assetMeta) ctx.assetMeta = extra.assetMeta;
    if (extra.pseudo) ctx.pseudo = extra.pseudo;
    if (extra.hasInlineStyle) ctx.originHints = { ...ctx.originHints, hasInlineStyle: true };
    if (extra.intrinsicWidth) ctx.intrinsicWidth = extra.intrinsicWidth;
    if (extra.intrinsicHeight) ctx.intrinsicHeight = extra.intrinsicHeight;
  }
  deriveElementContextMetadata(raw.elements, raw.viewport);

  const cssom = await page
    .evaluate(collectStyleDeclarations, {
      elements: raw.elements.flatMap((element) =>
        element.context ? [{ selector: element.selector, nodeId: element.context.nodeId }] : [],
      ),
      properties: DECLARATION_PROPERTIES,
    })
    .catch((error: unknown) => {
      diagErrors.push({
        stage: "cssom",
        category: classifyCaptureFailureCategory(error),
        message: error instanceof Error ? error.message.slice(0, 200) : "CSSOM collection failed",
      });
      return EMPTY_CSSOM;
    });
  const declaredById = new Map(cssom.elements.map((entry) => [entry.nodeId, entry.declarations]));

  const cdp = await collectCdpEvidence(page, raw.elements, {
    ...(options.disableCdp === undefined ? {} : { disabled: options.disableCdp }),
  });
  for (const err of cdp.errors.slice(0, 10)) {
    diagErrors.push({
      stage: err.stage,
      category: "optional-inspection-unsupported",
      message: err.message.slice(0, 300),
    });
  }

  const authoredGridByNodeId = new Map<number, string>();
  for (const element of raw.elements) {
    keepPaintVariables(element);
    const ctx = element.context;
    if (!ctx) continue;
    const decls = declaredById.get(ctx.nodeId);
    if (decls) ctx.declarations = decls;
    const cdpData = cdp.elementsByNodeId.get(ctx.nodeId);
    if (cdpData) {
      if (cdpData.platformFonts) ctx.platformFonts = cdpData.platformFonts;
      if (cdpData.blendedBackground !== undefined) {
        ctx.blendedBackground = cdpData.blendedBackground;
      }
      if (cdpData.textColorOpacity !== undefined) {
        ctx.textColorOpacity = cdpData.textColorOpacity;
      }
      if (cdpData.paintOrder !== undefined) ctx.paintOrder = cdpData.paintOrder;
      if (cdpData.accessibility) ctx.accessibility = cdpData.accessibility;
      if (cdpData.authoredGridColumns) {
        authoredGridByNodeId.set(ctx.nodeId, cdpData.authoredGridColumns);
      }
      if (cdpData.matchedAuthorRuleCount !== undefined || cdpData.hasUaRuleOnly !== undefined) {
        ctx.originHints = {
          ...ctx.originHints,
          ...(cdpData.matchedAuthorRuleCount !== undefined
            ? { matchedAuthorRuleCount: cdpData.matchedAuthorRuleCount }
            : {}),
          ...(cdpData.hasUaRuleOnly !== undefined ? { hasUaRuleOnly: cdpData.hasUaRuleOnly } : {}),
        };
      }
    }
    if (!authoredGridByNodeId.has(ctx.nodeId) && decls) {
      for (const decl of decls) {
        const gtc = decl.properties["grid-template-columns"];
        if (gtc && !decl.condition && !decl.state && gtc !== "none") {
          authoredGridByNodeId.set(ctx.nodeId, gtc);
        }
      }
    }
  }

  const structure = buildStructuralAnalysis(raw.elements, authoredGridByNodeId);
  const observations = buildCompactObservations({
    elements: raw.elements,
    viewport: raw.viewport,
    colorScheme,
    cssom,
    cdpMediaQueries: cdp.mediaQueries,
    activeAnimations: runtimeMeta.activeAnimations,
  });
  // Safe after `keepPaintVariables` and `buildCompactObservations` read all sides & outlines.
  compactRedundantStyleLonghands(raw.elements);

  const readiness: ReadinessReport = {
    domContentLoaded: options.readiness?.domContentLoaded ?? true,
    networkIdleTimedOut: options.readiness?.networkIdleTimedOut ?? false,
    lazyScrollSteps: options.readiness?.lazyScrollSteps ?? 0,
    innerScrollContainersScrolled: options.readiness?.innerScrollContainersScrolled ?? 0,
    mutationWaitMs: options.readiness?.mutationWaitMs ?? 0,
    fontsReady: options.readiness?.fontsReady ?? false,
    stylesheetsPending: options.readiness?.stylesheetsPending ?? 0,
    imagesPending: options.readiness?.imagesPending ?? 0,
    layoutStable: options.readiness?.layoutStable ?? false,
    readinessDurationMs: options.readiness?.readinessDurationMs ?? 0,
  };

  const limitations = [
    "Only selected viewport sizes are measured; intermediate widths and interaction states are not verified.",
    "Computed font-family is a declared stack; available platform glyph evidence is collected separately for representative elements.",
    "Generated before/after pseudo-element styles are sampled; third-party overlays are not verified.",
    "Motion properties describe computed declarations; playback, interaction states and visual asset style are not established.",
    ...(raw.truncated
      ? [
          "Only the sampled portion of the DOM was measured; content beyond the sampling limit may contain styles this document does not describe.",
        ]
      : []),
  ];
  const candidate: Record<string, unknown> & Partial<ValidatedVisualEvidence> = {
    version: 2,
    sourceUrl: page.url(),
    capturedAt: new Date().toISOString(),
    viewport: raw.viewport,
    colorScheme,
    elements: raw.elements,
    fonts: runtimeMeta.fonts,
    limitations,
    captureContext: {
      requestedViewport: raw.viewport,
      requestedColorScheme: colorScheme,
      devicePixelRatio: runtimeMeta.devicePixelRatio,
      documentScrollWidth: runtimeMeta.documentScrollWidth,
      documentScrollHeight: runtimeMeta.documentScrollHeight,
      provider: options.provider ?? "unknown",
      captureDurationMs: Date.now() - startedAt,
    },
    documentStructure: structure.documentStructure,
    layoutRelationships: structure.layoutRelationships,
    typographyObservations: observations.typographyObservations,
    fontResources: runtimeMeta.fontResources,
    colorObservations: observations.colorObservations,
    motionObservations: observations.motionObservations,
    cssEvidence: observations.cssEvidence,
    componentCandidates: structure.componentCandidates,
  };

  const validation = compactEvidenceToBudget(candidate, limits);
  if (validation.serializedBytes > CAPTURE_VIEW_MAX_BYTES) {
    throw new ExtractionError(
      "ARTIFACT_TOO_LARGE",
      "Structured capture evidence exceeded the allowed size budget.",
      { failureReason: "artifact-too-large" },
    );
  }
  candidate.internalDiagnostics = {
    schemaVersion: 2,
    sampling: {
      ...raw.sampling,
      sampledElements: raw.elements.length,
      representedRoles: [...new Set(raw.elements.map((el) => el.role))].slice(0, 60),
      offscreenRetained: raw.elements.filter((el) => el.context?.inViewport === false).length,
      decorativeIconsRetained: raw.elements.filter((el) => el.context?.decorative === true).length,
      shadowElementsSampled: raw.elements.filter((el) => (el.context?.shadowDepth ?? 0) > 0).length,
      truncated: raw.truncated,
    },
    compaction: {
      ...observations.compaction,
      serializedBytes: validation.serializedBytes,
    },
    capabilities: cdp.capabilities,
    readiness,
    validation: {
      valid: validation.valid,
      issues: validation.issues,
    },
    errors: diagErrors.slice(0, 20),
  };

  const parsed = parseVisualEvidence(candidate);
  if (!parsed) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Computed-style evidence did not match the validated contract.",
    );
  }
  return { visualEvidence: parsed, truncated: raw.truncated };
}
