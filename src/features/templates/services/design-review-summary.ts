import type { TemplateArtifactRow, TemplateRow } from "~/db/schema";
import type {
  TemplateDesignData,
  TemplateDesignDataV2,
} from "~/features/templates/types/design-data";
import type {
  AdminDesignReviewSummary,
  DesignAdminReview,
  DesignReviewOverrides,
} from "~/features/templates/types/design-review";
import { DESIGN_MD_PARSER_VERSION } from "./design-parser/constants";

/**
 * Preserves administrator review overrides during reprocessing / parser upgrades.
 * Overrides whose target entity vanished after source changes are marked
 * `needs_review` instead of being silently dropped or silently applied.
 */
export function mergeReviewOnReprocess(
  previousReview: DesignAdminReview | undefined,
  nextData: TemplateDesignDataV2,
): TemplateDesignDataV2 {
  if (!previousReview?.preservedAcrossReprocess || !previousReview.overrides) {
    return nextData;
  }
  const sourceChanged =
    previousReview.baseSourceSha256 !== undefined &&
    previousReview.baseSourceSha256 !== nextData.source.sha256;
  const ov = previousReview.overrides;
  const colorIds = new Set(nextData.colors?.entries.map((c) => c.id) ?? []);
  const typeIds = new Set(nextData.typography?.scale.map((t) => t.id) ?? []);
  const compIds = new Set(nextData.components?.map((c) => c.id) ?? []);
  const spaceIds = new Set(nextData.spacing?.scale.map((s) => s.id) ?? []);
  const shapeIds = new Set(nextData.shapes?.radii.map((r) => r.id) ?? []);
  const surfaceIds = new Set(nextData.surfaces?.surfaces.map((s) => s.id) ?? []);
  const elevIds = new Set(nextData.surfaces?.elevation.map((e) => e.id) ?? []);
  const conflictIds = new Set(nextData.parsing.conflicts.map((c) => c.id));

  const mapStatus = <T extends { targetId: string; status: "active" | "needs_review" }>(
    list: readonly T[] | undefined,
    validIds: ReadonlySet<string>,
  ) =>
    list?.map((item) => ({
      ...item,
      status:
        sourceChanged || !validIds.has(item.targetId) ? ("needs_review" as const) : item.status,
    }));

  const mergedOverrides: DesignReviewOverrides = {
    ...(ov.overview ? { overview: ov.overview } : {}),
    ...(ov.hiddenSectionKeys ? { hiddenSectionKeys: ov.hiddenSectionKeys } : {}),
    ...(ov.resolvedConflictIds
      ? { resolvedConflictIds: ov.resolvedConflictIds.filter((id) => conflictIds.has(id)) }
      : {}),
    ...(ov.conflictResolutions
      ? { conflictResolutions: ov.conflictResolutions.filter((r) => conflictIds.has(r.conflictId)) }
      : {}),
    ...(ov.colorOverrides ? { colorOverrides: mapStatus(ov.colorOverrides, colorIds) } : {}),
    ...(ov.typographyOverrides
      ? { typographyOverrides: mapStatus(ov.typographyOverrides, typeIds) }
      : {}),
    ...(ov.componentOverrides
      ? { componentOverrides: mapStatus(ov.componentOverrides, compIds) }
      : {}),
    ...(ov.spacingOverrides ? { spacingOverrides: mapStatus(ov.spacingOverrides, spaceIds) } : {}),
    ...(ov.shapeOverrides ? { shapeOverrides: mapStatus(ov.shapeOverrides, shapeIds) } : {}),
    ...(ov.surfaceOverrides
      ? { surfaceOverrides: mapStatus(ov.surfaceOverrides, surfaceIds) }
      : {}),
    ...(ov.elevationOverrides
      ? { elevationOverrides: mapStatus(ov.elevationOverrides, elevIds) }
      : {}),
  };

  const resolvedSet = new Set([
    ...(mergedOverrides.resolvedConflictIds ?? []),
    ...(mergedOverrides.conflictResolutions?.map((r) => r.conflictId) ?? []),
  ]);
  const updatedConflicts = nextData.parsing.conflicts.map((conflict) => ({
    ...conflict,
    resolutionStatus: resolvedSet.has(conflict.id)
      ? ("admin_resolved" as const)
      : ("unresolved" as const),
  }));

  return {
    ...nextData,
    parsing: { ...nextData.parsing, conflicts: updatedConflicts },
    review: {
      ...previousReview,
      baseSourceSha256: nextData.source.sha256,
      baseParserVersion: nextData.parsing.parserVersion,
      overrides: mergedOverrides,
    },
  };
}

export function buildAdminDesignReviewSummary(
  template: Pick<TemplateRow, "id" | "slug">,
  sourceArtifact: Pick<TemplateArtifactRow, "sha256"> | null,
  designData: TemplateDesignData | null,
): AdminDesignReviewSummary {
  const sourceSha256 = sourceArtifact?.sha256 ?? null;
  if (!designData) {
    return {
      templateId: template.id,
      slug: template.slug,
      sourceSha256,
      derivedSourceSha256: null,
      isStale: Boolean(sourceSha256),
      parserVersion: null,
      currentParserVersion: DESIGN_MD_PARSER_VERSION,
      parserOutdated: true,
      validationState: "missing",
      recognizedCategories: [],
      unclassifiedSections: [],
      warnings: [],
      conflicts: [],
      unresolvedReferences: [],
      circularReferences: [],
      sourceAssociations: [],
      counts: {
        colors: 0,
        fonts: 0,
        typeScale: 0,
        spacing: 0,
        radii: 0,
        borders: 0,
        surfaces: 0,
        elevation: 0,
        components: 0,
        guidelines: 0,
        tokens: 0,
      },
      review: null,
      canPublishDesignData: false,
    };
  }
  if (designData.schemaVersion === 1) {
    return {
      templateId: template.id,
      slug: template.slug,
      sourceSha256,
      derivedSourceSha256: null,
      isStale: true,
      parserVersion: designData.parsing.parserVersion,
      currentParserVersion: DESIGN_MD_PARSER_VERSION,
      parserOutdated: true,
      validationState: "partial",
      recognizedCategories: [],
      unclassifiedSections: [],
      warnings: designData.parsing.warnings,
      conflicts: [],
      unresolvedReferences: [],
      circularReferences: [],
      sourceAssociations: [],
      counts: {
        colors: designData.colors?.length ?? 0,
        fonts: designData.typography?.fonts.length ?? 0,
        typeScale: designData.typography?.scale.length ?? 0,
        spacing: designData.spacing?.length ?? 0,
        radii: designData.radius?.length ?? 0,
        borders: 0,
        surfaces: 0,
        elevation: 0,
        components: designData.components?.length ?? 0,
        guidelines: designData.guidelines?.length ?? 0,
        tokens: 0,
      },
      review: null,
      canPublishDesignData: false,
    };
  }

  const isStale = sourceSha256 !== null && designData.source.sha256 !== sourceSha256;
  const unresolvedConflicts = designData.parsing.conflicts.filter(
    (c) => c.resolutionStatus !== "admin_resolved",
  );
  const canPublish =
    !isStale &&
    designData.parsing.validationState !== "failed" &&
    unresolvedConflicts.length === 0 &&
    designData.parsing.circularReferences.length === 0;

  return {
    templateId: template.id,
    slug: template.slug,
    sourceSha256,
    derivedSourceSha256: designData.source.sha256,
    isStale,
    parserVersion: designData.parsing.parserVersion,
    currentParserVersion: DESIGN_MD_PARSER_VERSION,
    parserOutdated:
      designData.parsing.parserVersion !== DESIGN_MD_PARSER_VERSION &&
      designData.parsing.parserVersion !== `${DESIGN_MD_PARSER_VERSION}+canonical`,
    validationState: designData.parsing.validationState,
    recognizedCategories: designData.parsing.coverage.recognizedCategories,
    unclassifiedSections: designData.parsing.coverage.unclassifiedSections,
    warnings: designData.parsing.warnings,
    conflicts: designData.parsing.conflicts,
    unresolvedReferences: designData.parsing.unresolvedReferences,
    circularReferences: designData.parsing.circularReferences,
    sourceAssociations: designData.parsing.sourceAssociations,
    counts: {
      colors: designData.colors?.entries.length ?? 0,
      fonts: designData.typography?.fonts.length ?? 0,
      typeScale: designData.typography?.scale.length ?? 0,
      spacing:
        (designData.spacing?.scale.length ?? 0) +
        (designData.spacing?.componentProperties?.length ?? 0),
      radii: designData.shapes?.radii.length ?? 0,
      borders: designData.shapes?.borders.length ?? 0,
      surfaces: designData.surfaces?.surfaces.length ?? 0,
      elevation: designData.surfaces?.elevation.length ?? 0,
      components: designData.components?.length ?? 0,
      guidelines: designData.guidelines?.length ?? 0,
      tokens:
        (designData.tokenDefinitions?.css.length ?? 0) +
        (designData.tokenDefinitions?.tailwindTheme.length ?? 0) +
        (designData.tokenDefinitions?.json.length ?? 0),
    },
    review: designData.review ?? null,
    canPublishDesignData: canPublish,
  };
}
