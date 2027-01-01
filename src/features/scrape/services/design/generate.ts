import { type VisualEvidence, visualEvidenceSchema } from "~/features/scrape/types/design-evidence";
import { designLanguageSchema } from "~/features/scrape/types/design-language";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import type { DesignVisualCapture } from "~/features/scrape/types/design-visual";
import {
  AI_SYNTHESIS_TOTAL_TIMEOUT_MS,
  DESIGN_SYNTHESIS_DETAIL_MAX_CHARS,
} from "~/features/scrape/types/limits";
import {
  type RenderDesignMdOptions,
  renderDesignMd,
  validateDesignMd,
} from "~/features/scrape/utils/design/md-render";
import { type AiChatCompletion, completeAiChat } from "~/lib/ai/client";
import { type AiConfig, resolveAiConfig } from "~/lib/ai/config";
import { ExtractionError } from "~/lib/errors";
import { buildDesignModel } from "./model";
import {
  enrichmentDetailForCause,
  type SynthesisCause,
  type SynthesisOutcome,
  synthesisToRenderOptions,
} from "./synthesis";
import { runSynthesis, type SynthesisLog } from "./synthesis-run";

export interface DesignMdEnrichment {
  status: "applied" | "unavailable";
  detail?: string;
  /** Typed failure cause, safe to persist and return to the client. */
  cause?: SynthesisCause;
}

export interface GenerateDesignMdOptions {
  /** At most one ephemeral screenshot, associated with the measured scope. */
  visual?: { viewId: number; capture: DesignVisualCapture };
  /** Captured page title forwarded into the model instead of a generic heading. */
  title?: string;
  /** Worker or request cancellation. Aborting this signal stops the whole job. */
  signal?: AbortSignal;
  /** Maximum milliseconds the optional AI step may consume. */
  aiBudgetMs?: number;
  /** Explicit config/prompt injection for deterministic tests. */
  aiConfig?: AiConfig;
  chat?: AiChatCompletion;
  /** Overrides the transient-failure retry delay in tests. */
  retryDelayMs?: number;
  /** Developer diagnostics for each synthesis attempt. */
  log?: SynthesisLog;
  onActivity?: (activity: string) => void | Promise<void>;
}

export interface PrepareDesignModelOptions {
  title?: string;
}

/** Validates captured evidence at the strict schema boundary. */
function validateDesignEvidence(evidence: unknown): VisualEvidence {
  const parsed = visualEvidenceSchema.safeParse(evidence);
  if (!parsed.success) {
    throw new ExtractionError(
      "CAPTURE_FAILED",
      "Visual evidence did not match the validated contract.",
    );
  }
  if (parsed.data.elements.length === 0) {
    throw new ExtractionError("NO_ANALYZABLE_CONTENT", "Visual evidence is not available.");
  }
  return parsed.data;
}

/** Deterministic model construction: the authoritative source for both renderers. */
export function prepareDesignModel(
  evidence: unknown,
  options: PrepareDesignModelOptions = {},
): DesignTokenModel {
  return buildDesignModel(
    validateDesignEvidence(evidence),
    options.title ? { title: options.title } : {},
  );
}

export interface GeneratedDesignMd {
  document: string;
  enrichment: DesignMdEnrichment;
  /** The validated model both renderers read. */
  model: DesignTokenModel;
}

function unavailable(cause: SynthesisCause, detail?: string): DesignMdEnrichment {
  return {
    status: "unavailable",
    detail: (detail ?? enrichmentDetailForCause(cause)).slice(0, DESIGN_SYNTHESIS_DETAIL_MAX_CHARS),
    cause,
  };
}

function deterministicDocument(model: DesignTokenModel): string {
  const document = renderDesignMd(model, { enrichmentUnavailable: true });
  const issue = validateDesignMd(document)[0];
  if (issue) {
    throw new ExtractionError(
      "UNEXPECTED_ERROR",
      `The generated DESIGN.md did not pass document validation: ${issue.detail}`,
    );
  }
  return document;
}

function measurementOnly(
  model: DesignTokenModel,
  cause: SynthesisCause,
  detail?: string,
): GeneratedDesignMd {
  return { document: deterministicDocument(model), enrichment: unavailable(cause, detail), model };
}

/**
 * Generates the canonical DESIGN.md from validated evidence. The deterministic
 * model renderer always produces a complete document; live AI enrichment is
 * optional and any failure degrades to the measurement-only document.
 */
export async function generateDesignMd(
  evidence: VisualEvidence,
  options: GenerateDesignMdOptions = {},
): Promise<GeneratedDesignMd> {
  const model = prepareDesignModel(evidence, options.title ? { title: options.title } : {});
  return generateDesignMdFromModel(model, options);
}

/**
 * Generates DESIGN.md from a model already built during the extraction stage,
 * so the persisted lifecycle stages correspond to real work.
 */
export async function generateDesignMdFromModel(
  model: DesignTokenModel,
  options: GenerateDesignMdOptions = {},
): Promise<GeneratedDesignMd> {
  const config = options.aiConfig ?? resolveAiConfig(process.env);
  if (!config.configured) return measurementOnly(model, "unconfigured");

  const budgetMs = Math.max(
    0,
    Math.min(options.aiBudgetMs ?? AI_SYNTHESIS_TOTAL_TIMEOUT_MS, AI_SYNTHESIS_TOTAL_TIMEOUT_MS),
  );
  if (budgetMs <= 0 || options.signal?.aborted) {
    if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    return measurementOnly(model, "timeout");
  }

  await options.onActivity?.("AI enrichment is analyzing the measured design model");
  const budgetController = new AbortController();
  let budgetExpired = false;
  const budgetTimer = setTimeout(() => {
    budgetExpired = true;
    budgetController.abort();
  }, budgetMs);
  const onExternalAbort = () => budgetController.abort();
  options.signal?.addEventListener("abort", onExternalAbort, { once: true });

  const context = {
    config,
    chat: options.chat ?? completeAiChat,
    signal: budgetController.signal,
    ...(options.signal ? { externalSignal: options.signal } : {}),
    isBudgetExpired: () => budgetExpired,
    ...(options.log ? { log: options.log } : {}),
    ...(options.retryDelayMs === undefined ? {} : { retryDelayMs: options.retryDelayMs }),
  };
  const views = model.views ?? [];
  const runViews =
    views.length > 0
      ? views.map((view) => ({ id: view.id, model: view.model }))
      : [{ id: 1, model }];
  let outcomes: { id: number; model: DesignTokenModel; outcome: SynthesisOutcome }[];
  try {
    // Captures are independent, so they share one budget concurrently instead
    // of the later captures running out of time behind the earlier ones.
    outcomes = await Promise.all(
      runViews.map(async (view) => ({
        ...view,
        outcome: await runSynthesis(view.model, {
          ...context,
          ...(config.visionEnabled && options.visual?.viewId === view.id
            ? { visual: options.visual.capture }
            : {}),
        }),
      })),
    );
  } finally {
    clearTimeout(budgetTimer);
    options.signal?.removeEventListener("abort", onExternalAbort);
    budgetController.abort();
  }

  const language = model.language
    ? designLanguageSchema.safeParse({
        ...model.language,
        views: model.language.views.map((view, index) => {
          const synthesis = outcomes[index]?.outcome.synthesis;
          return synthesis
            ? {
                ...view,
                interpretation: {
                  essence: synthesis.essence,
                  overview: synthesis.overview,
                  identity: synthesis.identityNarrative,
                  principles: synthesis.layoutPrinciples,
                  recommendations: synthesis.implementationGuidance,
                  componentPatterns: synthesis.componentPatterns.map(({ name, description }) => ({
                    name,
                    description,
                  })),
                  semanticBindings: synthesis.semanticBindings,
                  artDirection: synthesis.artDirection,
                  families: synthesis.families?.map(({ variant, ...family }) => ({
                    ...family,
                    ...(variant ? { variant } : {}),
                  })),
                },
              }
            : view;
        }),
      })
    : undefined;
  if (language && !language.success) return measurementOnly(model, "unsupported_claim");
  const enrichedModel = language?.success ? { ...model, language: language.data } : model;

  // The legacy document keeps its measurement-only status if any view failed.
  // Independently validated scope interpretations remain in the canonical model.
  const failed = outcomes.find(({ outcome }) => outcome.status === "unavailable")?.outcome;
  if (failed) return measurementOnly(enrichedModel, failed.cause ?? "provider", failed.detail);

  const [first] = outcomes;
  let renderOptions: RenderDesignMdOptions = first?.outcome.synthesis
    ? synthesisToRenderOptions(first.outcome.synthesis, first.model)
    : {};
  if (views.length > 0) {
    // Each capture's limitations are listed once through viewOptions; repeating
    // the first capture's in the shared options would drop their AI label.
    const { limitations: _scoped, ...shared } = renderOptions;
    renderOptions = {
      ...shared,
      viewOptions: Object.fromEntries(
        outcomes.map(({ id, model: scoped, outcome }) => [
          id,
          outcome.synthesis ? synthesisToRenderOptions(outcome.synthesis, scoped) : {},
        ]),
      ),
    };
  }

  const document = renderDesignMd(model, renderOptions);
  const issue = validateDesignMd(document)[0];
  if (issue) {
    options.log?.("enriched document rejected", { code: issue.code, detail: issue.detail });
    return measurementOnly(model, "invalid_document");
  }
  return {
    document,
    enrichment: { status: "applied" },
    model: enrichedModel,
  };
}
