import { type VisualEvidence, visualEvidenceSchema } from "~/features/scrape/types/design-evidence";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import {
  AI_SYNTHESIS_MAX_ATTEMPTS,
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
  buildSynthesisInstruction,
  buildSynthesisPayload,
  classifySynthesisCause,
  enrichmentDetailForCause,
  parseSynthesisResponse,
  type SynthesisCause,
  type SynthesisOutcome,
  synthesisMaxOutputTokens,
  synthesisToRenderOptions,
} from "./synthesis";

export interface DesignMdEnrichment {
  status: "applied" | "unavailable";
  detail?: string;
  /** Typed failure cause, safe to persist and return to the client. */
  cause?: SynthesisCause;
}

export interface GenerateDesignMdOptions {
  /** Captured page title forwarded into the model instead of a generic heading. */
  title?: string;
  /** Worker or request cancellation. Aborting this signal stops the whole job. */
  signal?: AbortSignal;
  /** Maximum milliseconds the optional AI step may consume. */
  aiBudgetMs?: number;
  /** Explicit config/prompt injection for deterministic tests. */
  aiConfig?: AiConfig;
  chat?: AiChatCompletion;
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

function renderModelDesignMd(model: DesignTokenModel, options: RenderDesignMdOptions = {}): string {
  return renderDesignMd(model, options);
}

function assertDocumentValid(document: string): void {
  const issues = validateDesignMd(document);
  if (issues.length > 0) {
    throw new ExtractionError(
      "UNEXPECTED_ERROR",
      `The generated DESIGN.md did not pass document validation: ${issues[0]?.detail ?? "unknown"}`,
    );
  }
}

function unavailable(cause: SynthesisCause, detail?: string): DesignMdEnrichment {
  return {
    status: "unavailable",
    detail: (detail ?? enrichmentDetailForCause(cause)).slice(0, DESIGN_SYNTHESIS_DETAIL_MAX_CHARS),
    cause,
  };
}

function deterministicDocument(model: DesignTokenModel, enrichment: DesignMdEnrichment): string {
  const document = renderModelDesignMd(model, {
    enrichmentUnavailable: true,
    ...(enrichment.detail ? { enrichmentDetail: enrichment.detail } : {}),
  });
  assertDocumentValid(document);
  return document;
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
  if (!config.configured) {
    const enrichment = unavailable("unconfigured");
    return { document: deterministicDocument(model, enrichment), enrichment, model };
  }

  const budgetMs = Math.max(
    0,
    Math.min(options.aiBudgetMs ?? AI_SYNTHESIS_TOTAL_TIMEOUT_MS, AI_SYNTHESIS_TOTAL_TIMEOUT_MS),
  );
  if (budgetMs <= 0 || options.signal?.aborted) {
    if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    const enrichment = unavailable("timeout");
    return { document: deterministicDocument(model, enrichment), enrichment, model };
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

  const chat = options.chat ?? completeAiChat;
  const views = model.views ?? [];
  const runViews =
    views.length > 0
      ? views.map((view) => ({ id: view.id, model: view.model }))
      : [{ id: 1, model }];
  const outcomes: { id: number; model: DesignTokenModel; outcome: SynthesisOutcome }[] = [];

  try {
    for (const view of runViews) {
      if (options.signal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
      const outcome = await synthesizeModelWithRetry(view.model, {
        config,
        chat,
        signal: budgetController.signal,
        externalSignal: options.signal,
        isBudgetExpired: () => budgetExpired,
      });
      outcomes.push({ ...view, outcome });
    }
  } finally {
    clearTimeout(budgetTimer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }

  const firstUnavailable = outcomes.find(({ outcome }) => outcome.status === "unavailable");
  const allApplied = firstUnavailable === undefined;
  const enrichment: DesignMdEnrichment = allApplied
    ? { status: "applied" }
    : unavailable(firstUnavailable.outcome.cause ?? "provider", firstUnavailable.outcome.detail);

  let renderOptions: RenderDesignMdOptions = {};
  if (views.length > 0) {
    const applied = outcomes.find(({ outcome }) => outcome.synthesis);
    renderOptions = {
      ...(allApplied && applied?.outcome.synthesis
        ? synthesisToRenderOptions(applied.outcome.synthesis, applied.model)
        : {}),
      viewOptions: Object.fromEntries(
        outcomes.map(({ id, model: scoped, outcome }) => [
          id,
          outcome.synthesis ? synthesisToRenderOptions(outcome.synthesis, scoped) : {},
        ]),
      ),
    };
  } else {
    const single = outcomes[0]?.outcome;
    if (single?.synthesis) {
      renderOptions = synthesisToRenderOptions(single.synthesis, model);
    }
  }

  const document = renderModelDesignMd(model, {
    ...renderOptions,
    enrichmentUnavailable: enrichment.status === "unavailable",
    ...(enrichment.detail ? { enrichmentDetail: enrichment.detail } : {}),
  });
  assertDocumentValid(document);
  return { document, enrichment, model };
}

interface SynthesisRunContext {
  config: Extract<AiConfig, { configured: true }>;
  chat: AiChatCompletion;
  signal: AbortSignal;
  externalSignal?: AbortSignal;
  isBudgetExpired: () => boolean;
}

async function synthesizeModelWithRetry(
  model: DesignTokenModel,
  context: SynthesisRunContext,
): Promise<SynthesisOutcome> {
  let lastOutcome: SynthesisOutcome | null = null;
  for (let attempt = 1; attempt <= AI_SYNTHESIS_MAX_ATTEMPTS; attempt += 1) {
    if (context.externalSignal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    if (context.isBudgetExpired() || context.signal.aborted) {
      const cause: SynthesisCause = "timeout";
      return {
        synthesis: null,
        status: "unavailable",
        detail: enrichmentDetailForCause(cause),
        cause,
      };
    }
    try {
      const response = await context.chat(context.config, {
        system: buildSynthesisInstruction(model.settings?.depth ?? "standard"),
        messages: [{ role: "user", content: buildSynthesisPayload(model) }],
        signal: context.signal,
        maxOutputTokens: synthesisMaxOutputTokens(),
      });
      if (context.externalSignal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
      if (context.isBudgetExpired()) {
        const outcome: SynthesisOutcome = {
          synthesis: null,
          status: "unavailable",
          detail: enrichmentDetailForCause("timeout"),
          cause: "timeout",
        };
        return outcome;
      }
      const outcome = parseSynthesisResponse(response.text, model, response);
      if (outcome.status === "applied") return outcome;
      lastOutcome = outcome;
      if (outcome.cause !== "truncated" && outcome.cause !== "empty") return outcome;
    } catch (error) {
      if (error instanceof ExtractionError) throw error;
      if (context.externalSignal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
      const cause: SynthesisCause = context.isBudgetExpired()
        ? "timeout"
        : classifySynthesisCause(error, context.signal);
      lastOutcome = {
        synthesis: null,
        status: "unavailable",
        detail: enrichmentDetailForCause(cause),
        cause,
      };
      // Provider and empty-response failures may be transient; retry within the
      // fixed attempt ceiling. Validation failures are never retried.
      if (cause !== "provider" && cause !== "empty") return lastOutcome;
    }
  }
  return (
    lastOutcome ?? {
      synthesis: null,
      status: "unavailable",
      detail: enrichmentDetailForCause("provider"),
      cause: "provider",
    }
  );
}
