import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiConfig } from "./config";

const mocks = vi.hoisted(() => ({
  createOpenAI: vi.fn(),
  streamText: vi.fn(),
}));

vi.mock("@ai-sdk/openai", () => ({ createOpenAI: mocks.createOpenAI }));
vi.mock("ai", () => ({ streamText: mocks.streamText }));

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
  | { type: "finish"; finishReason: string; rawFinishReason?: string };

function fakeStream(parts: StreamPart[], finishReason = "stop") {
  return {
    fullStream: (async function* () {
      for (const part of parts) yield part;
    })(),
    finishReason: Promise.resolve(finishReason),
    rawFinishReason: Promise.resolve(finishReason),
  };
}

function setupProvider() {
  const chat = vi.fn((model: string) => ({ provider: "chat", model }));
  mocks.createOpenAI.mockReturnValue({ chat });
  return chat;
}

afterEach(() => {
  mocks.createOpenAI.mockReset();
  mocks.streamText.mockReset();
  vi.useRealTimers();
});

describe("9Router Vercel AI SDK client", () => {
  it("pins provider.chat(model), normalizes messages and collects text deltas", async () => {
    const chat = setupProvider();
    mocks.streamText.mockReturnValue(
      fakeStream([
        { type: "raw", rawValue: { choices: [{ delta: { reasoning_content: "thinking" } }] } },
        { type: "reasoning-delta", text: "more" },
        { type: "text-delta", text: '{"essence":' },
        { type: "text-delta", text: '"measured"}' },
        { type: "finish", finishReason: "length", rawFinishReason: "length" },
      ]),
    );
    const signal = new AbortController().signal;
    const result = await completeAiChat(CONFIG, {
      system: "system prompt",
      messages: [{ role: "user", content: "payload" }],
      signal,
      maxOutputTokens: 500,
    });
    expect(mocks.createOpenAI).toHaveBeenCalledWith({
      baseURL: "http://localhost:20128/v1",
      apiKey: "test-key",
    });
    expect(chat).toHaveBeenCalledWith("approved-model");
    const options = mocks.streamText.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      system: "system prompt",
      messages: [{ role: "user", content: "payload" }],
      include: { rawChunks: true },
      maxOutputTokens: 500,
      maxRetries: 0,
    });
    expect(options.stopSequences).toEqual(["<|eot_id|>", "<|end_of_text|>", "===DONE==="]);
    expect(result).toMatchObject({
      text: '{"essence":"measured"}',
      finishReason: "length",
      rawFinishReason: "length",
    });
  });

  it("surfaces provider, empty, abort and oversized responses with types", async () => {
    setupProvider();
    mocks.streamText.mockReturnValue(
      fakeStream([{ type: "error", error: new Error("upstream secret-key") }]),
    );
    await expect(
      completeAiChat(CONFIG, {
        messages: [{ role: "user", content: "x" }],
        signal: new AbortController().signal,
        maxOutputTokens: 100,
      }),
    ).rejects.toMatchObject({ kind: "provider" });

    mocks.streamText.mockReturnValue(fakeStream([]));
    await expect(
      completeAiChat(CONFIG, {
        messages: [{ role: "user", content: "x" }],
        signal: new AbortController().signal,
        maxOutputTokens: 100,
      }),
    ).rejects.toMatchObject({ kind: "empty" });

    mocks.streamText.mockReturnValue(fakeStream([{ type: "abort" }]));
    await expect(
      completeAiChat(CONFIG, {
        messages: [{ role: "user", content: "x" }],
        signal: new AbortController().signal,
        maxOutputTokens: 100,
      }),
    ).rejects.toMatchObject({ kind: "aborted" });

    mocks.streamText.mockReturnValue(fakeStream([{ type: "text-delta", text: "x".repeat(2_000) }]));
    await expect(
      completeAiChat(CONFIG, {
        messages: [{ role: "user", content: "x" }],
        signal: new AbortController().signal,
        maxOutputTokens: 100,
        maxResponseChars: 10,
      }),
    ).rejects.toMatchObject({ kind: "too-long" });
  });

  it("never calls the provider when already aborted", async () => {
    setupProvider();
    const controller = new AbortController();
    controller.abort();
    await expect(
      completeAiChat(CONFIG, {
        messages: [{ role: "user", content: "x" }],
        signal: controller.signal,
        maxOutputTokens: 100,
      }),
    ).rejects.toBeInstanceOf(AiClientError);
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it("enforces the stall watchdog as a timeout error", async () => {
    vi.useFakeTimers();
    setupProvider();
    mocks.streamText.mockReturnValue({
      fullStream: (async function* () {
        await new Promise<void>(() => undefined);
        return;
      })(),
      finishReason: Promise.resolve("stop"),
      rawFinishReason: Promise.resolve("stop"),
    });
    const pending = completeAiChat(CONFIG, {
      messages: [{ role: "user", content: "x" }],
      signal: new AbortController().signal,
      maxOutputTokens: 100,
    });
    const expectation = expect(pending).rejects.toMatchObject({ kind: "timeout" });
    await vi.advanceTimersByTimeAsync(46_000);
    await expectation;
  });
});
