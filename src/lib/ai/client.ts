import { createOpenAI } from "@ai-sdk/openai";
import { APICallError, type ModelMessage, Output, streamText } from "ai";
import type { z } from "zod";
import {
  AI_STREAM_STALL_TIMEOUT_MS,
  AI_SYNTHESIS_RESPONSE_MAX_CHARS,
  AI_SYNTHESIS_TOTAL_TIMEOUT_MS,
} from "~/features/scrape/types/limits";
import type { AiConfig } from "./config";

export interface AiChatRequest {
  instructions?: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  /**
   * Native JSON Schema constraint. Some 9Router upstreams drop it, so
   * `instructions` must state the same contract and the caller must validate.
   */
  schema?: z.ZodType;
  image?: Uint8Array;
  signal: AbortSignal;
  maxOutputTokens: number;
  maxResponseChars?: number;
}

interface AiUsage {
  input?: number;
  output?: number;
  reasoning?: number;
}

interface AiChatResult {
  text: string;
  finishReason?: string;
  rawFinishReason?: string;
  usage?: AiUsage;
}

export type AiClientErrorKind =
  | "timeout"
  | "aborted"
  | "provider"
  | "empty"
  | "too-long"
  | "authentication"
  | "rate-limited"
  | "unsupported-output"
  | "unsupported-input";

interface AiClientErrorOptions extends ErrorOptions {
  statusCode?: number;
  retryable?: boolean;
  retryAfterMs?: number;
}

export class AiClientError extends Error {
  readonly kind: AiClientErrorKind;
  readonly statusCode: number | undefined;
  /** True for transient failures a bounded retry may resolve. */
  readonly retryable: boolean;
  readonly retryAfterMs: number | undefined;

  constructor(kind: AiClientErrorKind, message?: string, options: AiClientErrorOptions = {}) {
    super(message ?? kind, options);
    this.name = "AiClientError";
    this.kind = kind;
    this.statusCode = options.statusCode;
    this.retryable =
      options.retryable ?? (kind === "provider" || kind === "empty" || kind === "rate-limited");
    this.retryAfterMs = options.retryAfterMs;
  }
}

export type AiChatCompletion = (
  config: Extract<AiConfig, { configured: true }>,
  request: AiChatRequest,
) => Promise<AiChatResult>;

const UNSUPPORTED_OUTPUT = /response_format|text\.format|json_schema|structured output/i;

// Provider errors are reduced to a kind and status; their bodies never leave
// this module because they can echo request content or account details.
function toProviderError(error: unknown): AiClientError {
  if (!APICallError.isInstance(error))
    return new AiClientError("provider", "provider-stream", { cause: error });
  const statusCode = error.statusCode;
  const options = { cause: error, ...(statusCode === undefined ? {} : { statusCode }) };
  if (statusCode === 401 || statusCode === 403)
    return new AiClientError("authentication", "provider-auth", options);
  if (statusCode === 429) {
    const seconds = Number(error.responseHeaders?.["retry-after"]);
    return new AiClientError("rate-limited", "provider-rate-limit", {
      ...options,
      ...(seconds > 0 ? { retryAfterMs: seconds * 1000 } : {}),
    });
  }
  if (
    (statusCode === 400 || statusCode === 422) &&
    UNSUPPORTED_OUTPUT.test(`${error.message} ${error.responseBody ?? ""}`)
  )
    return new AiClientError("unsupported-output", "provider-output-mode", options);
  if (
    (statusCode === 400 || statusCode === 422) &&
    /image|vision|multimodal|file input/i.test(`${error.message} ${error.responseBody ?? ""}`)
  )
    return new AiClientError("unsupported-input", "provider-image-mode", options);
  return new AiClientError("provider", "provider-api", {
    ...options,
    retryable: error.isRetryable,
  });
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (error instanceof AiClientError && error.kind === "aborted")
  );
}

/**
 * Streams one completion through 9Router using the Vercel AI SDK. It uses
 * `/v1/responses`: 9Router's Chat Completions translation drops
 * `response_format` for Codex-backed models, while the Responses path keeps
 * `text.format`. Stall, total, token and response-size bounds are enforced and
 * provider credentials never appear in errors.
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
  let usage: AiUsage | undefined;
  const totalDeadline = Date.now() + AI_SYNTHESIS_TOTAL_TIMEOUT_MS;

  // A caller abort must surface as cancellation; internal watchdogs surface as
  // timeout so the caller can degrade only the optional enrichment step.
  const internal = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => {
    internal.abort();
  };
  if (request.signal.aborted) throw new AiClientError("aborted");
  request.signal.addEventListener("abort", onExternalAbort, { once: true });

  let text = "";
  let lastProgress = Date.now();
  try {
    const result = streamText({
      model: provider.responses(config.model),
      messages: request.messages.map(
        (message, index): ModelMessage =>
          message.role === "user" && index === 0 && request.image
            ? {
                role: "user",
                content: [
                  { type: "text", text: message.content },
                  { type: "file", data: request.image, mediaType: "image/jpeg" },
                ],
              }
            : message,
      ),
      ...(request.schema ? { output: Output.object({ schema: request.schema }) } : {}),
      // `instructions` must travel as the Responses field: when it is empty,
      // 9Router injects the Codex coding-agent prompt into the request.
      providerOptions: {
        openai: {
          store: false,
          strictJsonSchema: true,
          ...(request.instructions ? { instructions: request.instructions } : {}),
        },
      },
      include: { rawChunks: true },
      abortSignal: internal.signal,
      maxOutputTokens: request.maxOutputTokens,
      maxRetries: 0,
      onError({ error }) {
        providerError = error;
      },
    });
    const iterator = result.stream[Symbol.asyncIterator]();
    while (true) {
      const now = Date.now();
      if (request.signal.aborted) throw new AiClientError("aborted");
      if (now >= totalDeadline) {
        timedOut = true;
        internal.abort();
        throw new AiClientError("timeout");
      }
      const stallMs = Math.min(
        Math.max(lastProgress + AI_STREAM_STALL_TIMEOUT_MS - now, 0),
        totalDeadline - now,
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
      // Any provider event, including reasoning and keep-alives, is progress.
      lastProgress = Date.now();
      if (part.type === "text-delta") {
        text += part.text;
        if (text.length > maxResponseChars) {
          internal.abort();
          throw new AiClientError("too-long");
        }
        continue;
      }
      if (part.type === "error") throw toProviderError(part.error);
      if (part.type === "abort") throw new AiClientError("aborted");
      if (part.type === "finish") {
        finishReason = part.finishReason || "unknown";
        rawFinishReason = part.rawFinishReason;
        const total = part.totalUsage;
        const reasoning = total?.outputTokenDetails?.reasoningTokens;
        usage = {
          ...(total?.inputTokens === undefined ? {} : { input: total.inputTokens }),
          ...(total?.outputTokens === undefined ? {} : { output: total.outputTokens }),
          ...(reasoning === undefined ? {} : { reasoning }),
        };
      }
    }
    if (request.signal.aborted) throw new AiClientError("aborted");
    if (!text.trim()) {
      if (providerError) throw toProviderError(providerError);
      throw new AiClientError("empty");
    }
    return {
      text,
      ...(finishReason === undefined ? {} : { finishReason }),
      ...(rawFinishReason === undefined ? {} : { rawFinishReason }),
      ...(usage === undefined ? {} : { usage }),
    };
  } catch (error) {
    if (error instanceof AiClientError) {
      if (error.kind === "timeout" && request.signal.aborted) throw new AiClientError("aborted");
      throw error;
    }
    if (request.signal.aborted || isAbortError(error)) throw new AiClientError("aborted");
    if (timedOut) throw new AiClientError("timeout");
    throw toProviderError(error);
  } finally {
    request.signal.removeEventListener("abort", onExternalAbort);
    if (!internal.signal.aborted) internal.abort();
  }
};
