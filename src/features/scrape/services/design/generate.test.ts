import { describe, expect, it, vi } from "vitest";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { VisualEvidence } from "~/features/scrape/types/design-evidence";
import { validateDesignMd } from "~/features/scrape/utils/design/md-render";
import type { AiChatCompletion, AiChatRequest } from "~/lib/ai/client";
import { AiClientError } from "~/lib/ai/client";
import type { AiConfig } from "~/lib/ai/config";
import { generateDesignMd, prepareDesignModel } from "./generate";

const configured: Extract<AiConfig, { configured: true }> = {
  configured: true,
  baseUrl: "http://localhost:20128/v1",
  apiKey: "test-key",
  model: "approved-test-model",
};

const unconfigured: AiConfig = {
  configured: false,
  reason: "missing-model",
  baseUrl: "http://localhost:20128/v1",
  model: "",
};

interface PayloadColor {
  index: number;
  value: string;
}
interface PayloadRadius {
  index: number;
  value: string;
}
interface PayloadTypeface {
  index: number;
  family: string;
}
interface PayloadSpacing {
  index: number;
  value: string;
}

function responseFromPayload(payload: {
  colors: PayloadColor[];
  radii: PayloadRadius[];
  typefaces: PayloadTypeface[];
  spacing: PayloadSpacing[];
}): string {
  const color = payload.colors[0];
  const radius = payload.radii[0];
  const typeface = payload.typefaces[0];
  const spacing = payload.spacing[0];
  return JSON.stringify({
    essence: "A measured interface.",
    overview: color ? `The measured palette includes ${color.value}.` : "Measured hierarchy.",
    identityNarrative: "Measured type and spacing establish a clear hierarchy.",
    componentPatterns:
      color && radius
        ? [
            {
              name: "Action button",
              description: `Uses the measured action colour with ${radius.value} radius.`,
              references: [
                { kind: "color", index: color.index },
                { kind: "radius", index: radius.index },
              ],
            },
          ]
        : [],
    layoutPrinciples: spacing ? [`Use the measured ${spacing.value} spacing step.`] : [],
    implementationGuidance: typeface ? [`Use ${typeface.family} for headings.`] : [],
    limitations: ["Interaction states were not measured."],
  });
}

function chatReturningValid(): {
  chat: AiChatCompletion;
  requests: AiChatRequest[];
} {
  const requests: AiChatRequest[] = [];
  const chat: AiChatCompletion = async (_config, request) => {
    requests.push(request);
    const payload = JSON.parse(request.messages[0]?.content ?? "{}") as {
      colors: PayloadColor[];
      radii: PayloadRadius[];
      typefaces: PayloadTypeface[];
      spacing: PayloadSpacing[];
    };
    return { text: responseFromPayload(payload), finishReason: "stop" };
  };
  return { chat, requests };
}

describe("deterministic generation and optional AI enrichment", () => {
  it("produces a valid canonical document without AI configuration", async () => {
    const result = await generateDesignMd(FIXTURE, {
      title: "Acme",
      aiConfig: unconfigured,
    });
    expect(result.enrichment).toMatchObject({
      status: "unavailable",
      cause: "unconfigured",
    });
    expect(result.enrichment.detail).toMatch(/not configured/i);
    expect(validateDesignMd(result.document)).toEqual([]);
    expect(result.document).toContain("# Acme - Style Reference");
    expect(result.document).toContain("### Colors & Semantic Roles");
    expect(result.document).toMatch(/AI analysis was not completed/i);
    expect(result.document).not.toContain("not configured");
    expect(result.model.colors.length).toBeGreaterThan(0);
  });

  it("applies validated structured enrichment with bounded output tokens", async () => {
    const { chat, requests } = chatReturningValid();
    const result = await generateDesignMd(FIXTURE, {
      title: "Acme",
      aiConfig: configured,
      chat,
    });
    expect(result.enrichment).toEqual({ status: "applied" });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.instructions).toMatch(/never invent/i);
    expect(requests[0]?.schema).toBeDefined();
    expect(requests[0]?.maxOutputTokens).toBeGreaterThan(0);
    expect(requests[0]?.messages[0]?.content).not.toContain("Pricing that scales with your team");
    expect(result.document).toContain("AI synthesis applied");
    expect(result.document).toContain("## Visual Identity");
    expect(result.document).toContain("(AI inference)");
    expect(validateDesignMd(result.document)).toEqual([]);
  });

  it("rejects invalid schema, unsupported claims and truncated output", async () => {
    const invalidSchema: AiChatCompletion = async () => ({
      text: JSON.stringify({ essence: "missing fields" }),
      finishReason: "stop",
    });
    const schemaResult = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat: invalidSchema,
    });
    expect(schemaResult.enrichment).toMatchObject({ status: "unavailable", cause: "schema" });
    expect(schemaResult.document).not.toContain("## Visual Identity");

    const claimChat = vi.fn<AiChatCompletion>(async (_config, request) => {
      const payload = JSON.parse(request.messages[0]?.content ?? "{}");
      const response = JSON.parse(responseFromPayload(payload));
      response.implementationGuidance = [
        "All buttons use 8px radius at every viewport, including hover.",
      ];
      return { text: JSON.stringify(response), finishReason: "stop" };
    });
    const claimResult = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat: claimChat,
    });
    expect(claimResult.enrichment).toMatchObject({
      status: "unavailable",
      cause: "unsupported_claim",
    });
    expect(claimChat).toHaveBeenCalledTimes(2);
    expect(claimResult.document).not.toContain("including hover");
    expect(validateDesignMd(claimResult.document)).toEqual([]);

    const truncatedChat: AiChatCompletion = async (_config, request) => {
      const payload = JSON.parse(request.messages[0]?.content ?? "{}");
      return { text: responseFromPayload(payload), finishReason: "length" };
    };
    const truncated = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat: truncatedChat,
    });
    expect(truncated.enrichment).toMatchObject({ status: "unavailable", cause: "truncated" });
    expect(validateDesignMd(truncated.document)).toEqual([]);
  });

  it("handles invalid JSON without overwriting the canonical document", async () => {
    const chat: AiChatCompletion = async () => ({ text: "not json", finishReason: "stop" });
    const result = await generateDesignMd(FIXTURE, { aiConfig: configured, chat });
    expect(result.enrichment).toMatchObject({
      status: "unavailable",
      cause: "invalid_json",
    });
    expect(result.document).toContain("### Colors & Semantic Roles");
  });

  it("asks once for a repair with the validation feedback and accepts the fix", async () => {
    const chat = vi.fn<AiChatCompletion>(async (_config, request) => {
      const payload = JSON.parse(request.messages[0]?.content ?? "{}");
      const response = JSON.parse(responseFromPayload(payload));
      if (request.messages.length === 1) response.overview = "Headings use 999px type.";
      return { text: JSON.stringify(response), finishReason: "stop" };
    });
    const log = vi.fn();
    const result = await generateDesignMd(FIXTURE, { aiConfig: configured, chat, log });
    expect(result.enrichment).toEqual({ status: "applied" });
    expect(chat).toHaveBeenCalledTimes(2);
    const repair = chat.mock.calls[1]?.[1].messages ?? [];
    expect(repair.map((message) => message.role)).toEqual(["user", "assistant", "user"]);
    expect(repair[0]).toEqual(chat.mock.calls[0]?.[1].messages[0]);
    expect(repair[2]?.content).toContain("overview: Prose cites measurement 999px");
    expect(log).toHaveBeenCalledWith(
      "design synthesis attempt",
      expect.objectContaining({ classification: "unknown_value", attempt: 1 }),
    );
    expect(result.document).not.toContain("999px");
  });

  it("does not retry permanent provider failures", async () => {
    for (const [kind, cause] of [["authentication", "authentication"]] as const) {
      const chat = vi.fn<AiChatCompletion>(async () => {
        throw new AiClientError(kind);
      });
      const result = await generateDesignMd(FIXTURE, { aiConfig: configured, chat });
      expect(chat).toHaveBeenCalledTimes(1);
      expect(result.enrichment).toMatchObject({ status: "unavailable", cause });
    }
  });

  it("switches a rejected native schema to locally validated JSON text once", async () => {
    const chat = vi.fn<AiChatCompletion>(async (_config, request) => {
      if (request.schema) throw new AiClientError("unsupported-output");
      return {
        text: responseFromPayload(JSON.parse(request.messages[0]?.content ?? "{}")),
        finishReason: "stop",
      };
    });
    const result = await generateDesignMd(FIXTURE, { aiConfig: configured, chat });
    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat.mock.calls[0]?.[1].schema).toBeDefined();
    expect(chat.mock.calls[1]?.[1].schema).toBeUndefined();
    expect(result.enrichment.status).toBe("applied");
    const rejected = vi.fn<AiChatCompletion>(async () => {
      throw new AiClientError("unsupported-output");
    });
    const failed = await generateDesignMd(FIXTURE, { aiConfig: configured, chat: rejected });
    expect(rejected).toHaveBeenCalledTimes(2);
    expect(failed.enrichment).toMatchObject({ status: "unavailable", cause: "unsupported_output" });
  });

  it("retries a rate limit once within the fixed attempt ceiling", async () => {
    const chat = vi.fn<AiChatCompletion>(async () => {
      throw new AiClientError("rate-limited", undefined, { retryAfterMs: 1 });
    });
    const result = await generateDesignMd(FIXTURE, { aiConfig: configured, chat });
    expect(chat).toHaveBeenCalledTimes(2);
    expect(result.enrichment).toMatchObject({ status: "unavailable", cause: "rate_limited" });
  });

  it("bounds provider retries and still succeeds if a retry works", async () => {
    const alwaysFails = vi.fn<AiChatCompletion>(async () => {
      throw new AiClientError("provider", "upstream failure");
    });
    const failed = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat: alwaysFails,
      retryDelayMs: 1,
    });
    expect(alwaysFails).toHaveBeenCalledTimes(2);
    expect(failed.enrichment).toMatchObject({ status: "unavailable", cause: "provider" });

    let attempts = 0;
    const retrySucceeds: AiChatCompletion = async (_config, request) => {
      attempts += 1;
      if (attempts === 1) throw new AiClientError("provider", "transient");
      const payload = JSON.parse(request.messages[0]?.content ?? "{}");
      return { text: responseFromPayload(payload), finishReason: "stop" };
    };
    const applied = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat: retrySucceeds,
      retryDelayMs: 1,
    });
    expect(attempts).toBe(2);
    expect(applied.enrichment).toEqual({ status: "applied" });
  });

  it("bounds empty-response retries and degrades to the measurement-only document", async () => {
    const emptyChat = vi.fn<AiChatCompletion>(async () => {
      throw new AiClientError("empty");
    });
    const result = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat: emptyChat,
      retryDelayMs: 1,
    });
    expect(emptyChat).toHaveBeenCalledTimes(2);
    expect(result.enrichment).toMatchObject({ status: "unavailable", cause: "empty" });
    expect(validateDesignMd(result.document)).toEqual([]);
  });

  it("degrades a timeout to the measurement-only document", async () => {
    const chat: AiChatCompletion = async (_config, request) =>
      await new Promise((_, reject) => {
        request.signal.addEventListener("abort", () => reject(new AiClientError("aborted")), {
          once: true,
        });
      });
    const result = await generateDesignMd(FIXTURE, {
      aiConfig: configured,
      chat,
      aiBudgetMs: 15,
    });
    expect(result.enrichment).toMatchObject({ status: "unavailable", cause: "timeout" });
    expect(validateDesignMd(result.document)).toEqual([]);
  });

  it("propagates job cancellation and does not classify it as a degraded success", async () => {
    const controller = new AbortController();
    const chat: AiChatCompletion = async () => {
      controller.abort();
      throw new AiClientError("aborted");
    };
    await expect(
      generateDesignMd(FIXTURE, {
        aiConfig: configured,
        chat,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: "JOB_TIMEOUT" });
    controller.abort();
    await expect(
      generateDesignMd(FIXTURE, { aiConfig: configured, chat, signal: controller.signal }),
    ).rejects.toMatchObject({ code: "JOB_TIMEOUT" });
  });

  it("runs synthesis per capture and degrades if any view is invalid", async () => {
    const mobile = structuredClone(FIXTURE);
    mobile.viewport = { width: 390, height: 844 };
    mobile.colorScheme = "light";
    const evidence: VisualEvidence = { ...structuredClone(FIXTURE), additionalViews: [mobile] };
    const { chat, requests } = chatReturningValid();
    const applied = await generateDesignMd(evidence, { aiConfig: configured, chat });
    expect(requests).toHaveLength(2);
    expect(JSON.parse(requests[0]?.messages[0]?.content ?? "{}").viewport.width).toBe("1440px");
    expect(JSON.parse(requests[1]?.messages[0]?.content ?? "{}").viewport.width).toBe("390px");
    expect(applied.enrichment).toEqual({ status: "applied" });
    expect(applied.document).toContain("Action button (AI inference)");
    // AI limitations from every capture stay labelled as inference.
    expect(applied.document).toContain(
      "- AI inference (Capture 1), AI inference (Capture 2): Interaction states were not measured.",
    );

    const partialFailure: AiChatCompletion = async (_config, request) => {
      const payload = JSON.parse(request.messages[0]?.content ?? "{}");
      if (payload.viewport.width === "390px") return { text: "not json", finishReason: "stop" };
      return { text: responseFromPayload(payload), finishReason: "stop" };
    };
    const degraded = await generateDesignMd(evidence, {
      aiConfig: configured,
      chat: partialFailure,
    });
    expect(degraded.enrichment).toMatchObject({ status: "unavailable", cause: "invalid_json" });
    expect(degraded.document).toMatch(/AI analysis was not completed/i);
    expect(degraded.document).not.toContain("(AI inference)");
    expect(degraded.document).not.toContain("AI synthesis applied");
    expect(validateDesignMd(degraded.document)).toEqual([]);
  });

  it("validates evidence strictly and fails closed when unavailable", async () => {
    const empty = structuredClone(FIXTURE);
    empty.elements = [];
    await expect(generateDesignMd(empty, { aiConfig: unconfigured })).rejects.toMatchObject({
      code: "NO_ANALYZABLE_CONTENT",
    });
    expect(() => prepareDesignModel({ nope: true })).toThrowError(
      expect.objectContaining({ code: "CAPTURE_FAILED" }),
    );
    expect(prepareDesignModel(FIXTURE, { title: "Fixture" }).title).toBe("Fixture");
  });
});
