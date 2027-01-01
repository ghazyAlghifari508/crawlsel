import type * as AiSdk from "ai";
import { APICallError } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AiConfig } from "./config";

const mocks = vi.hoisted(() => ({
  createOpenAI: vi.fn(),
  streamText: vi.fn(),
}));

vi.mock("@ai-sdk/openai", () => ({ createOpenAI: mocks.createOpenAI }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof AiSdk>()),
  streamText: mocks.streamText,
}));

import { AiClientError, completeAiChat } from "./client";

const CONFIG: Extract<AiConfig, { configured: true }> = {
  configured: true,
  baseUrl: "http://localhost:20128/v1",
  apiKey: "test-key",
  model: "approved-model",
};

type StreamPart =
  | { type: "text-delta"; text: string }
  | { type: "reasoning-delta"; text: string }
  | { type: "raw"; rawValue: unknown }
  | { type: "error"; error: unknown }
  | { type: "abort" }
  | {
      type: "finish";
      finishReason: string;
      rawFinishReason?: string;
      totalUsage?: {
        inputTokens?: number;
        outputTokens?: number;
        outputTokenDetails?: { reasoningTokens?: number };
      };
    };

function fakeStream(parts: StreamPart[]) {
  return {
    stream: (async function* () {
      for (const part of parts) yield part;
    })(),
  };
}

function setupProvider() {
  const responses = vi.fn((model: string) => ({ provider: "responses", model }));
  mocks.createOpenAI.mockReturnValue({ responses });
  return responses;
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    messages: [{ role: "user" as const, content: "x" }],
    signal: new AbortController().signal,
    maxOutputTokens: 100,
    ...overrides,
  };
}

function apiError(statusCode: number, extra: { responseBody?: string; retryAfter?: string } = {}) {
  return new APICallError({
    message: "upstream rejected the request with secret-key",
    url: "http://localhost:20128/v1/responses",
    requestBodyValues: {},
    statusCode,
    ...(extra.responseBody === undefined ? {} : { responseBody: extra.responseBody }),
    ...(extra.retryAfter === undefined
      ? {}
      : { responseHeaders: { "retry-after": extra.retryAfter } }),
  });
}

afterEach(() => {
  mocks.createOpenAI.mockReset();
  mocks.streamText.mockReset();
  vi.useRealTimers();
});

describe("9Router Vercel AI SDK client", () => {
  it("uses the Responses API with instructions, native schema and usage reporting", async () => {
    const responses = setupProvider();
    mocks.streamText.mockReturnValue(
      fakeStream([
        { type: "raw", rawValue: { type: "response.created" } },
        { type: "reasoning-delta", text: "more" },
        { type: "text-delta", text: '{"essence":' },
        { type: "text-delta", text: '"measured"}' },
        {
          type: "finish",
          finishReason: "length",
          rawFinishReason: "max_output_tokens",
          totalUsage: {
            inputTokens: 40,
            outputTokens: 12,
            outputTokenDetails: { reasoningTokens: 5 },
          },
        },
      ]),
    );
    const result = await completeAiChat(
      CONFIG,
      request({ instructions: "system prompt", schema: z.strictObject({ essence: z.string() }) }),
    );
    expect(mocks.createOpenAI).toHaveBeenCalledWith({
      baseURL: "http://localhost:20128/v1",
      apiKey: "test-key",
    });
    expect(responses).toHaveBeenCalledWith("approved-model");
    const options = mocks.streamText.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      providerOptions: {
        openai: { store: false, strictJsonSchema: true, instructions: "system prompt" },
      },
      maxOutputTokens: 100,
      maxRetries: 0,
    });
    // A system message would leave `instructions` empty and 9Router would add its own prompt.
    expect(options).not.toHaveProperty("system");
    expect(options.output).toBeDefined();
    expect(result).toEqual({
      text: '{"essence":"measured"}',
      finishReason: "length",
      rawFinishReason: "max_output_tokens",
      usage: { input: 40, output: 12, reasoning: 5 },
    });
  });

  it("attaches the bounded screenshot as a supported image file part", async () => {
    setupProvider();
    mocks.streamText.mockReturnValue(
      fakeStream([
        { type: "text-delta", text: "Observed visual" },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    const image = new Uint8Array([255, 216, 255, 217]);
    await completeAiChat(CONFIG, request({ image }));
    expect(mocks.streamText.mock.calls[0]?.[0]).toMatchObject({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "x" },
            { type: "file", data: image, mediaType: "image/jpeg" },
          ],
        },
      ],
    });
    mocks.streamText.mockReturnValue(
      fakeStream([
        {
          type: "error",
          error: apiError(400, { responseBody: "model does not support image input" }),
        },
      ]),
    );
    await expect(completeAiChat(CONFIG, request({ image }))).rejects.toMatchObject({
      kind: "unsupported-input",
    });
  });

  it("surfaces provider, empty, abort and oversized responses with types", async () => {
    setupProvider();
    mocks.streamText.mockReturnValue(
      fakeStream([{ type: "error", error: new Error("upstream secret-key") }]),
    );
    await expect(completeAiChat(CONFIG, request())).rejects.toMatchObject({ kind: "provider" });

    mocks.streamText.mockReturnValue(fakeStream([]));
    await expect(completeAiChat(CONFIG, request())).rejects.toMatchObject({ kind: "empty" });

    mocks.streamText.mockReturnValue(fakeStream([{ type: "abort" }]));
    await expect(completeAiChat(CONFIG, request())).rejects.toMatchObject({ kind: "aborted" });

    mocks.streamText.mockReturnValue(fakeStream([{ type: "text-delta", text: "x".repeat(2_000) }]));
    await expect(completeAiChat(CONFIG, request({ maxResponseChars: 10 }))).rejects.toMatchObject({
      kind: "too-long",
    });
  });

  it("classifies provider HTTP failures and marks only transient ones retryable", async () => {
    setupProvider();
    const cases = [
      { error: apiError(401), kind: "authentication", retryable: false },
      { error: apiError(429, { retryAfter: "3" }), kind: "rate-limited", retryable: true },
      {
        error: apiError(400, { responseBody: "Unsupported parameter: text.format" }),
        kind: "unsupported-output",
        retryable: false,
      },
      { error: apiError(404), kind: "provider", retryable: false },
      { error: apiError(503), kind: "provider", retryable: true },
    ];
    for (const { error, kind, retryable } of cases) {
      mocks.streamText.mockReturnValue(fakeStream([{ type: "error", error }]));
      const failure = await completeAiChat(CONFIG, request()).catch((caught: unknown) => caught);
      expect(failure).toBeInstanceOf(AiClientError);
      expect(failure).toMatchObject({ kind, retryable });
      expect((failure as Error).message).not.toContain("secret-key");
    }
    mocks.streamText.mockReturnValue(
      fakeStream([{ type: "error", error: apiError(429, { retryAfter: "3" }) }]),
    );
    await expect(completeAiChat(CONFIG, request())).rejects.toMatchObject({ retryAfterMs: 3_000 });
  });

  it("never calls the provider when already aborted", async () => {
    setupProvider();
    const controller = new AbortController();
    controller.abort();
    await expect(
      completeAiChat(CONFIG, request({ signal: controller.signal })),
    ).rejects.toBeInstanceOf(AiClientError);
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it("enforces the stall watchdog as a timeout error", async () => {
    vi.useFakeTimers();
    setupProvider();
    mocks.streamText.mockReturnValue({
      stream: (async function* () {
        await new Promise<void>(() => undefined);
        return;
      })(),
    });
    const pending = completeAiChat(CONFIG, request());
    const expectation = expect(pending).rejects.toMatchObject({ kind: "timeout" });
    await vi.advanceTimersByTimeAsync(46_000);
    await expectation;
  });
});
