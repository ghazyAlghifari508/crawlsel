import type {
  DesignEvidenceLimits,
  ValidatedVisualEvidence,
} from "~/features/scrape/types/design-evidence";
import type { CaptureFailureCategory } from "~/features/scrape/types/design-evidence-context";
import { ExtractionError } from "~/lib/errors";

export const CAPTURE_VIEW_MAX_BYTES = 800_000;

export interface CaptureEvidenceValidationResult {
  valid: boolean;
  issues: string[];
  serializedBytes: number;
}

/**
 * Internal DI-02 failure classification preserving distinct technical causes
 * without altering public user-facing error contracts.
 */
export function classifyCaptureFailureCategory(error: unknown): CaptureFailureCategory {
  if (error instanceof ExtractionError) {
    if (error.code === "JOB_TIMEOUT" || error.failureReason === "job-timeout") {
      return "cancellation";
    }
    if (error.code === "BROWSER_CAPACITY") return "provider-capacity-failure";
    if (error.code === "WEBSITE_NAVIGATION_TIMEOUT") return "page-readiness-timeout";
    if (error.code === "WEBSITE_ACCESS_DENIED") return "website-access-restricted";
    if (
      error.code === "WEBSITE_NOT_FOUND" ||
      error.code === "WEBSITE_SERVER_ERROR" ||
      error.code === "WEBSITE_RATE_LIMITED"
    ) {
      return "website-unavailable";
    }
    if (error.code === "WEBSITE_BLOCKED") return "navigation-failure";
    if (error.failureReason === "browser-disconnect" || error.failureReason === "browser-init") {
      return "browser-connection-failure";
    }
    if (error.code === "ARTIFACT_TOO_LARGE") return "resource-budget-exceeded";
    if (error.code === "CAPTURE_FAILED") return "evidence-collection-failure";
  }
  return "evidence-collection-failure";
}

export function validateCaptureEvidence(
  view: Partial<ValidatedVisualEvidence>,
  limits: DesignEvidenceLimits,
): CaptureEvidenceValidationResult {
  const issues: string[] = [];
  const elements = view.elements ?? [];
  if (!view.viewport || view.viewport.width <= 0 || view.viewport.height <= 0) {
    issues.push("invalid-viewport");
  }
  if (elements.length > limits.elements) {
    issues.push(`element-budget-exceeded:${elements.length}>${limits.elements}`);
  }
  const nodeIds = new Set<number>();
  for (const element of elements) {
    if (element.width <= 0 || element.height <= 0) issues.push("invalid-element-geometry");
    const ctx = element.context;
    if (!ctx) continue;
    if (nodeIds.has(ctx.nodeId)) issues.push(`duplicate-node-id:${ctx.nodeId}`);
    nodeIds.add(ctx.nodeId);
  }
  for (const element of elements) {
    const parentId = element.context?.parentId;
    if (parentId !== undefined && element.context) {
      if (!nodeIds.has(parentId) || parentId >= element.context.nodeId) {
        issues.push(`invalid-parent-ref:${element.context.nodeId}->${parentId}`);
        break;
      }
    }
  }
  for (const edge of view.documentStructure?.edges ?? []) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      issues.push("invalid-structure-edge-ref");
      break;
    }
  }
  for (const rel of view.layoutRelationships ?? []) {
    if (!nodeIds.has(rel.containerId) || rel.childIds.some((id) => !nodeIds.has(id))) {
      issues.push("invalid-layout-relationship-ref");
      break;
    }
  }
  for (const candidate of view.componentCandidates ?? []) {
    if (
      !nodeIds.has(candidate.rootNodeId) ||
      candidate.representativeNodeIds.some((id) => !nodeIds.has(id))
    ) {
      issues.push("invalid-component-candidate-ref");
      break;
    }
  }
  for (const obs of view.typographyObservations ?? []) {
    if (!obs.familyStack.trim() || !obs.fontSize.trim()) {
      issues.push("invalid-typography-tuple");
      break;
    }
  }
  for (const color of view.colorObservations ?? []) {
    if (!Number.isFinite(color.alpha) || color.alpha < 0 || color.alpha > 1) {
      issues.push("invalid-color-alpha");
      break;
    }
  }
  const serializedBytes = Buffer.byteLength(JSON.stringify(view), "utf8");
  if (serializedBytes > CAPTURE_VIEW_MAX_BYTES) {
    issues.push(`serialized-budget-exceeded:${serializedBytes}>${CAPTURE_VIEW_MAX_BYTES}`);
  }
  return { valid: issues.length === 0, issues: issues.slice(0, 40), serializedBytes };
}

/**
 * Deterministically compacts optional verbose arrays when a single view
 * approaches the persistence budget, preserving core elements, structure,
 * typography tuples, and component candidates intact.
 */
export function compactEvidenceToBudget(
  view: Record<string, unknown> & Partial<ValidatedVisualEvidence>,
  limits: DesignEvidenceLimits,
): CaptureEvidenceValidationResult {
  let check = validateCaptureEvidence(view, limits);
  if (check.serializedBytes <= CAPTURE_VIEW_MAX_BYTES) return check;
  const trimmers: Array<() => boolean> = [
    () => {
      if (!view.colorObservations || view.colorObservations.length <= 40) return false;
      view.colorObservations = view.colorObservations.slice(
        0,
        Math.floor(view.colorObservations.length / 2),
      );
      return true;
    },
    () => {
      if (!view.cssEvidence || view.cssEvidence.customProperties.length <= 40) return false;
      view.cssEvidence = {
        ...view.cssEvidence,
        customProperties: view.cssEvidence.customProperties.slice(
          0,
          Math.floor(view.cssEvidence.customProperties.length / 2),
        ),
      };
      return true;
    },
    () => {
      if (!view.layoutRelationships || view.layoutRelationships.length <= 30) return false;
      view.layoutRelationships = view.layoutRelationships.slice(
        0,
        Math.floor(view.layoutRelationships.length / 2),
      );
      return true;
    },
    () => {
      if (!view.motionObservations || view.motionObservations.declared.length <= 15) return false;
      view.motionObservations = {
        ...view.motionObservations,
        declared: view.motionObservations.declared.slice(
          0,
          Math.floor(view.motionObservations.declared.length / 2),
        ),
      };
      return true;
    },
    () => {
      if (!view.cssEvidence || view.cssEvidence.mediaQueries.length <= 20) return false;
      view.cssEvidence = {
        ...view.cssEvidence,
        mediaQueries: view.cssEvidence.mediaQueries.slice(
          0,
          Math.floor(view.cssEvidence.mediaQueries.length / 2),
        ),
      };
      return true;
    },
    () => {
      let trimmed = false;
      for (const element of view.elements ?? []) {
        if (element.context?.declarations && element.context.declarations.length > 6) {
          element.context.declarations = element.context.declarations.slice(0, 6);
          trimmed = true;
        }
      }
      return trimmed;
    },
  ];
  for (let round = 0; round < 6 && check.serializedBytes > CAPTURE_VIEW_MAX_BYTES; round += 1) {
    let changed = false;
    for (const trim of trimmers) {
      if (trim()) changed = true;
    }
    if (!changed) break;
    check = validateCaptureEvidence(view, limits);
  }
  return check;
}
