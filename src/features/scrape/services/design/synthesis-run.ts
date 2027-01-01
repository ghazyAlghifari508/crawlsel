import { setTimeout as sleep } from "node:timers/promises";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import {
  DESIGN_VISUAL_MAX_BYTES,
  type DesignVisualCapture,
} from "~/features/scrape/types/design-visual";
import {
  AI_RETRY_AFTER_MAX_MS,
  AI_RETRY_DELAY_MS,
  AI_SYNTHESIS_MAX_ATTEMPTS,
} from "~/features/scrape/types/limits";
import { type AiChatCompletion, type AiChatRequest, AiClientError } from "~/lib/ai/client";
import type { AiConfig } from "~/lib/ai/config";
import { ExtractionError } from "~/lib/errors";
import {
  buildSynthesisEvidence,
  buildSynthesisInstruction,
  classifySynthesisCause,
  designSynthesisSchema,
  enrichmentDetailForCause,
  parseSynthesisResponse,
  retainSupportedInterpretations,
  type SynthesisCause,
  type SynthesisOutcome,
  synthesisMaxOutputTokens,
} from "./synthesis";

export type SynthesisLog = (message: string, context: Record<string, unknown>) => void;

export interface SynthesisRunContext {
  config: Extract<AiConfig, { configured: true }>;
  visual?: DesignVisualCapture;
  chat: AiChatCompletion;
  /** Aborts when the AI budget expires or the job is cancelled. */
  signal: AbortSignal;
  externalSignal?: AbortSignal;
  isBudgetExpired: () => boolean;
  log?: SynthesisLog;
  retryDelayMs?: number;
}

const REPAIR_ISSUE_LIMIT = 10;
const LOG_ISSUE_LIMIT = 10;

// Failures the model can fix itself when told exactly what was wrong.
const REPAIRABLE: Partial<Record<SynthesisCause, true>> = {
  invalid_json: true,
  schema: true,
  unknown_reference: true,
  unknown_value: true,
  unsupported_claim: true,
};

function repairRequest(outcome: SynthesisOutcome): string {
  const issues = outcome.issues?.length
    ? outcome.issues.slice(0, REPAIR_ISSUE_LIMIT).map((issue) => `- ${issue.path}: ${issue.detail}`)
    : ["- The reply was not one JSON object matching the contract."];
  return [
    "Your previous reply failed validation:",
    ...issues,
    "Return the complete corrected JSON object. Use only values present in the evidence; when a statement cannot be supported, remove or reword it instead of adding a value.",
  ].join("\n");
}

function failure(cause: SynthesisCause): SynthesisOutcome {
  return {
    synthesis: null,
    status: "unavailable",
    cause,
    detail: enrichmentDetailForCause(cause),
  };
}

/**
 * Synthesizes one capture with a bounded number of attempts. A rejected reply
 * gets one repair request with the validation feedback, transient provider
 * failures are retried after a delay, and permanent failures stop at once.
 * Every retry is validated by the same rules as the first attempt.
 */
export async function runSynthesis(
  model: DesignTokenModel,
  context: SynthesisRunContext,
): Promise<SynthesisOutcome> {
  let visual =
    context.visual &&
    context.visual.image.byteLength > 0 &&
    context.visual.image.byteLength <= DESIGN_VISUAL_MAX_BYTES &&
    context.visual.regions.length > 0
      ? context.visual
      : undefined;
  let evidence = buildSynthesisEvidence(model, visual);
  const instructions = buildSynthesisInstruction(model.settings?.depth ?? "standard");
  let base: AiChatRequest["messages"] = [{ role: "user", content: evidence.payload }];
  let messages = base;
  let nativeSchema = true;
  let lastOutcome = failure("provider");
  for (let attempt = 1; attempt <= AI_SYNTHESIS_MAX_ATTEMPTS; attempt += 1) {
    if (context.externalSignal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
    if (context.isBudgetExpired() || context.signal.aborted) return failure("timeout");
    const startedAt = Date.now();
    const record = (fields: Record<string, unknown>) =>
      context.log?.("design synthesis attempt", {
        model: context.config.model,
        adapter: "@ai-sdk/openai responses",
        outputStrategy: nativeSchema ? "json_schema" : "validated_json_text",
        attempt,
        repair: messages !== base,
        durationMs: Date.now() - startedAt,
        evidenceChars: evidence.payload.length,
        visualInputBytes: visual?.image.byteLength ?? 0,
        ...fields,
      });
    try {
      const response = await context.chat(context.config, {
        instructions,
        messages,
        ...(visual ? { image: visual.image } : {}),
        ...(nativeSchema ? { schema: designSynthesisSchema } : {}),
        signal: context.signal,
        maxOutputTokens: synthesisMaxOutputTokens(),
      });
      if (context.externalSignal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
      if (context.isBudgetExpired()) return failure("timeout");
      const checked = parseSynthesisResponse(response.text, evidence, response);
      const outcome = retainSupportedInterpretations(response.text, evidence, checked);
      record({
        finishReason: response.finishReason,
        responseChars: response.text.length,
        // "usage" instead of token-named keys: the logger redacts those.
        usage: response.usage,
        classification: outcome.cause ?? "applied",
        issues: outcome.issues
          ?.slice(0, LOG_ISSUE_LIMIT)
          .map(({ code, path, detail }) => ({ code, path, detail })),
      });
      if (outcome.status === "applied") return outcome;
      lastOutcome = outcome;
      const cause = outcome.cause ?? "provider";
      if (REPAIRABLE[cause]) {
        messages = [
          ...base,
          { role: "assistant", content: response.text },
          { role: "user", content: repairRequest(outcome) },
        ];
      } else if (cause !== "truncated") {
        return outcome;
      }
    } catch (error) {
      if (error instanceof ExtractionError) throw error;
      if (context.externalSignal?.aborted) throw new ExtractionError("JOB_TIMEOUT");
      const cause = context.isBudgetExpired()
        ? "timeout"
        : classifySynthesisCause(error, context.signal);
      record({
        classification: cause,
        ...(error instanceof AiClientError
          ? { statusCode: error.statusCode, providerErrorKind: error.kind }
          : {}),
      });
      lastOutcome = failure(cause);
      if (
        visual &&
        error instanceof AiClientError &&
        error.kind === "unsupported-input" &&
        attempt < AI_SYNTHESIS_MAX_ATTEMPTS
      ) {
        visual = undefined;
        evidence = buildSynthesisEvidence(model);
        base = [{ role: "user", content: evidence.payload }];
        messages = base;
        continue;
      }
      // A router can reject native schema while accepting JSON text. Change the
      // request once; the same local schema and evidence checks remain mandatory.
      if (cause === "unsupported_output" && nativeSchema && attempt < AI_SYNTHESIS_MAX_ATTEMPTS) {
        nativeSchema = false;
        messages = base;
        continue;
      }
      if (!(error instanceof AiClientError && error.retryable) || cause === "timeout")
        return lastOutcome;
      if (attempt === AI_SYNTHESIS_MAX_ATTEMPTS) break;
      const delayMs = Math.min(
        error.retryAfterMs ?? context.retryDelayMs ?? AI_RETRY_DELAY_MS,
        AI_RETRY_AFTER_MAX_MS,
      );
      // An abort during the wait is handled by the checks at the top of the loop.
      await sleep(delayMs, undefined, { signal: context.signal }).catch(() => undefined);
    }
  }
  return lastOutcome;
}
