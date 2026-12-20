import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";
import {
  AI_STREAM_STALL_TIMEOUT_MS,
  AI_SYNTHESIS_RESPONSE_MAX_CHARS,
  AI_SYNTHESIS_TOTAL_TIMEOUT_MS,
} from "~/features/scrape/types/limits";
import type { AiConfig } from "./config";

export interface AiChatRequest {
  system?: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  signal: AbortSignal;
  maxOutputTokens: number;
  maxResponseChars?: number;
}

interface AiChatResult {
  text: string;
  finishReason?: string;
  rawFinishReason?: string;
}

export type AiClientErrorKind = "timeout" | "aborted" | "provider" | "empty" | "too-long";

export class AiClientError extends Error {
  readonly kind: AiClientErrorKind;

  constructor(kind: AiClientErrorKind, message?: string, options?: ErrorOptions) {
    super(message ?? kind, options);
    this.name = "AiClientError";
    this.kind = kind;
  }
}

export type AiChatCompletion = (
  config: Extract<AiConfig, { configured: true }>,
  request: AiChatRequest,
) => Promise<AiChatResult>;

function extractReasoningContent(rawValue: unknown): string | undefined {
  if (typeof rawValue !== "object" || rawValue === null || !("choices" in rawValue)) {
    return undefined;
  }
  const choices: unknown = rawValue.choices;
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  const first: unknown = choices[0];
  if (typeof first !== "object" || first === null || !("delta" in first)) return undefined;
  const delta: unknown = first.delta;
  if (typeof delta !== "object" || delta === null || !("reasoning_content" in delta)) {
    return undefined;
  }
  const content: unknown = delta.reasoning_content;
  return typeof content === "string" && content.length > 0 ? content : undefined;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (error instanceof AiClientError && error.kind === "aborted")
  );
}

/**
 * Streams one chat completion through 9Router using the Vercel AI SDK. It pins
 * `/v1/chat/completions` via `provider.chat(model)` and enforces stall, total,
 * token and response-size bounds. Provider credentials never appear in errors.
 */
export const completeAiChat: AiChatCompletion = async (config, request) => {
  const provider = createOpenAI({ baseURL: config.baseUrl, apiKey: config.apiKey });
  const maxResponseChars = Math.min(
    request.maxResponseChars ?? AI_SYNTHESIS_RESPONSE_MAX_CHARS,
    AI_SYNTHESIS_RESPONSE_MAX_CHARS,
  );
  let providerError: unknown = null;
  let finishReason: string | undefined;
  let rawFinishReason: string | undefined;
  const startedAt = Date.now();
  const totalDeadline = startedAt + AI_SYNTHESIS_TOTAL_TIMEOUT_MS;

  // A caller abort must surface as cancellation; internal watchdogs surface as
  // timeout so the caller can degrade only the optional enrichment step.
  const internal = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => {
    internal.abort();
  };
  if (request.signal.aborted) throw new AiClientError("aborted");
  request.signal.addEventListener("abort", onExternalAbort, { once: true });

  let result: ReturnType<typeof streamText>;
  try {
    result = streamText({
      model: provider.chat(config.model),
      ...(request.system ? { system: request.system } : {}),
      messages: request.messages,
      include: { rawChunks: true },
      abortSignal: internal.signal,
      maxOutputTokens: request.maxOutputTokens,
      maxRetries: 0,
      stopSequences: ["<|eot_id|>", "<|end_of_text|>", "===DONE==="],
      onError({ error }) {
        providerError = error;
      },
    });
  } catch (error) {
    request.signal.removeEventListener("abort", onExternalAbort);
    if (request.signal.aborted || isAbortError(error)) throw new AiClientError("aborted");
    throw new AiClientError("provider", "provider-init", { cause: error });
  }

  let text = "";
  let lastProgress = Date.now();
  try {
    const iterator = result.fullStream[Symbol.asyncIterator]();
    while (true) {
      const now = Date.now();
      if (request.signal.aborted) throw new AiClientError("aborted");
      if (now >= totalDeadline) {
        timedOut = true;
        internal.abort();
        throw new AiClientError("timeout");
      }
      const remainingTotal = totalDeadline - now;
      const stallMs = Math.min(
        Math.max(lastProgress + AI_STREAM_STALL_TIMEOUT_MS - now, 0),
        remainingTotal,
      );
      const stall = Promise.withResolvers<never>();
      const stallTimer = setTimeout(() => {
        timedOut = true;
        internal.abort();
        stall.reject(new AiClientError("timeout"));
      }, stallMs);
      const next = await Promise.race([iterator.next(), stall.promise]).finally(() => {
        clearTimeout(stallTimer);
      });
      if (next.done) break;
      const part = next.value;
      if (part.type === "reasoning-delta" || part.type === "raw") {
        const thinking =
          part.type === "reasoning-delta" ? part.text : extractReasoningContent(part.rawValue);
        if (thinking) lastProgress = Date.now();
        continue;
      }
      if (part.type === "text-delta") {
        if (!part.text) continue;
        lastProgress = Date.now();
        text += part.text;
        if (text.length > maxResponseChars) {
          internal.abort();
          throw new AiClientError("too-long");
        }
        continue;
      }
      if (part.type === "error") {
        throw new AiClientError("provider", "provider-stream", { cause: part.error });
      }
      if (part.type === "abort") {
        if (request.signal.aborted) throw new AiClientError("aborted");
        throw new AiClientError("aborted");
      }
      if (part.type === "finish") {
        finishReason = part.finishReason || "unknown";
        rawFinishReason = part.rawFinishReason;
      }
    }
    if (request.signal.aborted) throw new AiClientError("aborted");
    if (!text.trim()) {
      if (providerError) throw new AiClientError("provider", "provider-stream");
      throw new AiClientError("empty");
    }
    if (finishReason === undefined) {
      try {
        finishReason = (await result.finishReason) ?? "unknown";
        rawFinishReason = (await result.rawFinishReason) ?? rawFinishReason;
      } catch {
        finishReason = "error";
      }
    }
    return {
      text,
      ...(finishReason === undefined ? {} : { finishReason }),
      ...(rawFinishReason === undefined ? {} : { rawFinishReason }),
    };
  } catch (error) {
    if (error instanceof AiClientError) {
      if (error.kind === "timeout" && request.signal.aborted) throw new AiClientError("aborted");
      throw error;
    }
    if (request.signal.aborted || isAbortError(error)) throw new AiClientError("aborted");
    if (timedOut) throw new AiClientError("timeout");
    throw new AiClientError("provider", "provider-stream", { cause: error });
  } finally {
    request.signal.removeEventListener("abort", onExternalAbort);
    if (!internal.signal.aborted) internal.abort();
  }
};
