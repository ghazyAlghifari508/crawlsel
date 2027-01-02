import type { Browser } from "playwright";
import type { ScrapeMetadata } from "~/db/schema";
import type {
  CaptureSessionOptions,
  CaptureSessionResult,
} from "~/features/scrape/services/capture/session";
import { capturePage } from "~/features/scrape/services/capture/session";
import { saveScrapeDocument } from "~/features/scrape/services/documents";
import type { ExtractionHandler } from "~/features/scrape/services/jobs/handlers";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import { parseVisualEvidence } from "~/features/scrape/types/design-evidence";
import { DESIGN_AI_BUDGET_SAFETY_MS } from "~/features/scrape/types/limits";
import { parseScrapeRequest, type ScrapeRequest } from "~/features/scrape/types/request";
import { resolveAiConfig } from "~/lib/ai/config";
import { ExtractionError } from "~/lib/errors";
import { buildDesignCapturePlan, mergeDesignEvidence } from "./capture-plan";
import {
  type GenerateDesignMdOptions,
  generateDesignMdFromModel,
  prepareDesignModel,
} from "./generate";

export interface DesignExtractionDependencies {
  /** Test seam: delegates to the shared guarded capture session with a fixture policy. */
  capture?: (browser: Browser, options: CaptureSessionOptions) => Promise<CaptureSessionResult>;
  /** Test seam for deterministic AI synthesis behavior. */
  generate?: GenerateDesignMdOptions;
}

type DesignRequest = Extract<ScrapeRequest, { mode: "design" }>;

function parseDesignRequest(raw: unknown): DesignRequest {
  const request = parseScrapeRequest(raw);
  if (request.mode !== "design") {
    throw new ExtractionError("INVALID_REQUEST", "The job request is not a DESIGN.md extraction.");
  }
  return request;
}

function abortCheck(signal: AbortSignal): void {
  if (signal.aborted) throw new ExtractionError("JOB_TIMEOUT");
}

function isLeaseLost(error: unknown): boolean {
  return error instanceof ExtractionError && error.failureReason === "lease-lost";
}

function activityPatch(activity: string): Partial<ScrapeMetadata> {
  return { activity, activityStartedAt: new Date().toISOString() };
}

function cleanTitle(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed.slice(0, 300) : null;
}

function remainingAiBudget(deadlineAt: number | undefined): number | undefined {
  if (deadlineAt === undefined) return undefined;
  return Math.max(0, deadlineAt - Date.now() - DESIGN_AI_BUDGET_SAFETY_MS);
}

/**
 * Generate DESIGN.md handler: captures each requested viewport/color-scheme
 * combination through the shared guarded browser session, validates the
 * measured evidence, builds the deterministic model, renders DESIGN.md with
 * optional AI enrichment, and persists the versioned document under the fenced
 * job lifecycle.
 */
export function createDesignExtractionHandler(
  deps: DesignExtractionDependencies = {},
): ExtractionHandler {
  const capture = deps.capture ?? capturePage;

  return async (context) => {
    const request = parseDesignRequest(context.scrape.request);
    const { db, scrape, claim, signal, updater, log } = context;
    const settings = request.settings;
    const plan = buildDesignCapturePlan(settings);
    const aiConfig = deps.generate?.aiConfig ?? resolveAiConfig(process.env);
    const allowVisual =
      aiConfig.configured && aiConfig.visionEnabled === true && settings.focus === "complete";
    abortCheck(signal);

    await updater({
      status: "capturing",
      metadata: {
        ...activityPatch(`Capturing ${plan[0]?.label ?? "desktop view"} (1/${plan.length})`),
        attempt: Math.max(1, scrape.jobAttempts),
        designSettings: settings,
      },
    });

    const lease = await context.acquireBrowser();
    const views: ValidatedVisualEvidence[] = [];
    const captures: CaptureSessionResult[] = [];
    const releaseBrowser = async () => {
      await lease.release().catch(() => undefined);
    };
    try {
      const captureStartedAt = Date.now();
      try {
        for (const [index, view] of plan.entries()) {
          abortCheck(signal);
          if (index > 0) {
            await updater({
              metadata: activityPatch(`Capturing ${view.label} (${index + 1}/${plan.length})`),
            });
          }
          let captured: CaptureSessionResult;
          try {
            captured = await capture(lease.browser, {
              url: request.url,
              signal,
              viewport: view.viewport,
              ...(view.colorScheme ? { colorScheme: view.colorScheme } : {}),
              evidence: settings.depth,
              provider: lease.provider,
              ...(allowVisual && !captures.some((capture) => capture.designVisual)
                ? { designVisual: true }
                : {}),
            });
          } catch (error) {
            abortCheck(signal);
            throw error;
          }
          abortCheck(signal);
          if (!captured.evidence || captured.evidence.elements.length === 0) {
            throw new ExtractionError(
              "NO_ANALYZABLE_CONTENT",
              "Visual evidence was not available for one of the requested captures.",
            );
          }
          const parsedEvidence = parseVisualEvidence(captured.evidence);
          if (!parsedEvidence) {
            throw new ExtractionError(
              "CAPTURE_FAILED",
              "Visual evidence did not match the validated contract.",
            );
          }
          views.push(parsedEvidence);
          captures.push(captured);
        }
      } finally {
        await releaseBrowser();
        log("design browser lease released", {
          scrapeId: scrape.id,
          provider: lease.provider,
          viewsCaptured: captures.length,
          captureDurationMs: Date.now() - captureStartedAt,
        });
      }

      const first = captures[0];
      if (!first) throw new ExtractionError("CAPTURE_FAILED", "No viewport capture was produced.");
      const title = cleanTitle(first.title);
      const mergedEvidence = mergeDesignEvidence(views, settings);

      await updater({
        status: "extracting",
        ...(title === null ? {} : { columns: { title } }),
        metadata: {
          ...activityPatch("Validating visual evidence and building the design model"),
          finalUrl: first.finalUrl,
          capturedAt: new Date().toISOString(),
          viewport: plan[0]?.viewport ?? first.viewport,
          captureMode: "design-browser",
          responseReceived: first.httpStatus > 0,
          ...(first.httpStatus > 0 ? { httpStatus: first.httpStatus } : {}),
          resourceLoadTimedOut: captures.some((entry) => entry.resourceLoadTimedOut),
          assetFetchFailures: captures.reduce(
            (total, entry) => total + entry.stats.assetFailures,
            0,
          ),
          visualEvidence: mergedEvidence,
          designSettings: settings,
        },
      });
      abortCheck(signal);
      const model = prepareDesignModel(mergedEvidence, title ? { title } : {});
      abortCheck(signal);

      await updater({
        status: "generating",
        metadata: {
          ...activityPatch("Generating DESIGN.md from the measured design model"),
          designModelVersion: model.version,
        },
      });
      const inheritedBudget = deps.generate?.aiBudgetMs;
      const remainingBudget = remainingAiBudget(context.deadlineAt);
      const aiBudgetMs =
        inheritedBudget !== undefined
          ? inheritedBudget
          : remainingBudget !== undefined
            ? remainingBudget
            : undefined;
      const visualIndex = captures.findIndex((capture) => capture.designVisual !== undefined);
      const visualCapture = captures[visualIndex]?.designVisual;
      const generated = await generateDesignMdFromModel(model, {
        aiConfig,
        ...(visualCapture ? { visual: { viewId: visualIndex + 1, capture: visualCapture } } : {}),
        ...deps.generate,
        ...(aiBudgetMs === undefined ? {} : { aiBudgetMs }),
        signal,
        log: (message, context) => log(message, { scrapeId: scrape.id, ...context }),
        onActivity: async (activity) => {
          abortCheck(signal);
          await updater({ metadata: activityPatch(activity) });
        },
      });
      abortCheck(signal);

      await updater({
        status: "saving",
        metadata: {
          ...activityPatch("Saving the DESIGN.md document and enrichment status"),
          aiEnrichment: generated.enrichment.status,
          ...(generated.enrichment.detail
            ? { aiEnrichmentDetail: generated.enrichment.detail }
            : {}),
          ...(generated.enrichment.cause ? { aiEnrichmentCause: generated.enrichment.cause } : {}),
          designModelVersion: generated.documentModelVersion,
        },
      });
      abortCheck(signal);

      const document = await saveScrapeDocument(db, {
        scrapeId: scrape.id,
        userId: scrape.userId,
        designMd: generated.document,
        modelVersion: generated.documentModelVersion,
        designLanguage: generated.model.language,
        claim,
      });
      abortCheck(signal);
      const completed = await updater.complete({
        designDocumentVersion: document.version,
        designModelVersion: generated.documentModelVersion,
        aiEnrichment: generated.enrichment.status,
        ...(generated.enrichment.detail ? { aiEnrichmentDetail: generated.enrichment.detail } : {}),
        ...(generated.enrichment.cause ? { aiEnrichmentCause: generated.enrichment.cause } : {}),
      });
      if (!completed) {
        throw new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
          failureReason: "lease-lost",
        });
      }
    } catch (error) {
      if (isLeaseLost(error)) {
        log("design extraction lost its job lease", { scrapeId: scrape.id });
      }
      throw error;
    }
  };
}

export const designExtractionHandler = createDesignExtractionHandler();
