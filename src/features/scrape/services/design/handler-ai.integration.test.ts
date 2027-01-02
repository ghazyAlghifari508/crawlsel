import { describe, expect, it } from "vitest";
import { LocalChromiumProvider } from "~/features/scrape/services/capture/local-provider";
import type {
  CaptureSessionOptions,
  CaptureSessionResult,
} from "~/features/scrape/services/capture/session";
import { createDesignExtractionHandler } from "~/features/scrape/services/design/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import {
  captureResult,
  createHtmlWorkerFixture,
  waitFor,
} from "~/features/scrape/tests/html-worker-fixture";
import { validatePublicDesignMd as validateDesignMd } from "~/features/scrape/utils/design/public-document";
import { type AiChatCompletion, AiClientError } from "~/lib/ai/client";
import type { AiConfig } from "~/lib/ai/config";

const fixture = createHtmlWorkerFixture();
const { connection } = fixture;
const CONFIGURED: Extract<AiConfig, { configured: true }> = {
  configured: true,
  baseUrl: "http://localhost:20128/v1",
  apiKey: "test-key",
  model: "approved-test-model",
};

function designBody(url: string) {
  return {
    url,
    mode: "design" as const,
    settings: {
      viewport: "desktop",
      theme: "auto",
      depth: "standard",
      focus: "complete",
      codeReference: "both",
    },
  };
}

function viewFor(options: CaptureSessionOptions): CaptureSessionResult {
  const view = structuredClone(FIXTURE);
  view.sourceUrl = options.url;
  view.capturedAt = "2026-12-20T00:00:00.000Z";
  view.viewport = options.viewport ?? { width: 1440, height: 900 };
  return captureResult(options.url, {
    title: "AI Design Fixture",
    finalUrl: options.url,
    viewport: view.viewport,
    evidence: view,
  });
}

interface Payload {
  colors: Array<{ index: number; value: string }>;
  radii: Array<{ index: number; value: string }>;
  typefaces: Array<{ index: number; family: string }>;
  spacing: Array<{ index: number; value: string }>;
}

function validResponse(request: { messages: Array<{ content: string }> }): string {
  const payload = JSON.parse(request.messages[0]?.content ?? "{}") as Payload;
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

describe("Generate DESIGN.md AI integration in the worker lifecycle", () => {
  it("persists validated AI enrichment and only after generating stage", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    let jobId = "";
    let statusDuringAi = "";
    const chat: AiChatCompletion = async (_config, request) => {
      statusDuringAi = (await fixture.readJob(jobId)).status;
      return { text: validResponse(request), finishReason: "stop" };
    };
    const handler = createDesignExtractionHandler({
      capture: async (_browser, options) => viewFor(options),
      generate: { aiConfig: CONFIGURED, chat },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: designBody("https://sample.example/ai-success"),
    });
    jobId = submitted.id;
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(jobId)).status === "completed", {
      timeoutMs: 20_000,
    });
    controller.abort();
    await loop.done;

    expect(statusDuringAi).toBe("generating");
    const row = await fixture.readJob(jobId);
    expect(row.metadata).toMatchObject({
      stage: "completed",
      aiEnrichment: "applied",
      designModelVersion: 3,
      designDocumentVersion: 1,
    });
    expect(row.metadata.aiEnrichmentDetail).toBeUndefined();
    expect(row.metadata.aiEnrichmentCause).toBeUndefined();
    const detail = await readScrapeDetail(connection.db, { scrapeId: jobId, userId });
    const document = detail.document?.designMd ?? "";
    expect(document).not.toContain("AI synthesis applied");
    expect(document).toContain("## Visual Identity");
    expect(document).not.toContain("(AI inference)");
    expect(validateDesignMd(document)).toEqual([]);
  }, 30_000);

  it("keeps the job completed and the canonical document intact on provider failure", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const chat: AiChatCompletion = async () => {
      throw new AiClientError("provider", "upstream 500 secret-key exploded");
    };
    const handler = createDesignExtractionHandler({
      capture: async (_browser, options) => viewFor(options),
      generate: { aiConfig: CONFIGURED, chat },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: designBody("https://sample.example/ai-failure"),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(submitted.id)).status === "completed", {
      timeoutMs: 20_000,
    });
    controller.abort();
    await loop.done;

    const row = await fixture.readJob(submitted.id);
    expect(row.metadata).toMatchObject({
      stage: "completed",
      aiEnrichment: "unavailable",
      aiEnrichmentCause: "provider",
      designDocumentVersion: 1,
    });
    expect(row.metadata.errorDetail).toBeUndefined();
    const serialized = JSON.stringify(row.metadata);
    expect(serialized).not.toContain("secret-key");
    expect(serialized).not.toContain("upstream 500");
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    const document = detail.document?.designMd ?? "";
    expect(document).not.toMatch(/AI analysis was not completed/i);
    expect(document).toContain("## Color System");
    expect(document).not.toContain("secret-key");
    expect(validateDesignMd(document)).toEqual([]);
  }, 30_000);

  it("bounds AI work inside the worker timeout and completes deterministically", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    let attempts = 0;
    const chat: AiChatCompletion = async (_config, request) => {
      attempts += 1;
      return await new Promise((_, reject) => {
        request.signal.addEventListener("abort", () => reject(new AiClientError("aborted")), {
          once: true,
        });
      });
    };
    const handler = createDesignExtractionHandler({
      capture: async (_browser, options) => viewFor(options),
      generate: { aiConfig: CONFIGURED, chat, aiBudgetMs: 30 },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: designBody("https://sample.example/ai-slow"),
    });
    const started = Date.now();
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
      jobTimeoutMs: 2_000,
    });
    await waitFor(async () => (await fixture.readJob(submitted.id)).status === "completed", {
      timeoutMs: 15_000,
    });
    controller.abort();
    await loop.done;
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(attempts).toBe(1);
    const row = await fixture.readJob(submitted.id);
    expect(row.metadata).toMatchObject({
      stage: "completed",
      aiEnrichment: "unavailable",
      aiEnrichmentCause: "timeout",
    });
    const detail = await readScrapeDetail(connection.db, { scrapeId: submitted.id, userId });
    expect(validateDesignMd(detail.document?.designMd ?? "")).toEqual([]);
  }, 30_000);

  it("releases the browser lease immediately after capture and before AI synthesis (RC-21)", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    const events: string[] = [];
    const chat: AiChatCompletion = async (_config, request) => {
      events.push("ai-chat");
      return { text: validResponse(request), finishReason: "stop" };
    };
    const handler = createDesignExtractionHandler({
      capture: async (_browser, options) => {
        events.push("capture");
        return viewFor(options);
      },
      generate: { aiConfig: CONFIGURED, chat },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: designBody("https://sample.example/lease-release"),
    });
    const provider = new LocalChromiumProvider();
    try {
      const { loop, controller } = await fixture.startLoop({
        handlers: { design: handler },
        store: fs,
        acquireBrowser: async () => {
          const real = await provider.acquire();
          return {
            provider: "cloudflare",
            browser: real.browser,
            release: async () => {
              events.push("lease-release");
              await real.release();
            },
          };
        },
      });
      await waitFor(async () => (await fixture.readJob(submitted.id)).status === "completed", {
        timeoutMs: 20_000,
      });
      controller.abort();
      await loop.done;
    } finally {
      await provider.close();
    }

    expect(events).toEqual(["capture", "lease-release", "ai-chat"]);
  }, 30_000);
});
