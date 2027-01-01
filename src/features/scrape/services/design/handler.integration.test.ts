import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeDocuments } from "~/db/schema";
import type {
  CaptureSessionOptions,
  CaptureSessionResult,
} from "~/features/scrape/services/capture/session";
import { createDesignExtractionHandler } from "~/features/scrape/services/design/handler";
import { createHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import {
  deleteScrapeHistoryItem,
  loadScrapeHistoryPage,
} from "~/features/scrape/services/read/history";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { registeredModeRegistrations } from "~/features/scrape/services/workspace/mode-availability";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import {
  captureResult,
  createHtmlWorkerFixture,
  waitFor,
} from "~/features/scrape/tests/html-worker-fixture";
import { parseScrapeStatusResponse } from "~/features/scrape/types/detail";
import { parseScrapeHistorySearch } from "~/features/scrape/types/history";
import { describeScrapeModes } from "~/features/scrape/types/modes";
import { projectDesignLanguage } from "~/features/scrape/utils/design/language-tokens";
import { inspectorFromModel } from "~/features/scrape/utils/design/md-inspector";
import { validatePublicDesignMd as validateDesignMd } from "~/features/scrape/utils/design/public-document";
import { ExtractionError } from "~/lib/errors";

const fixture = createHtmlWorkerFixture();
const { connection } = fixture;
const UNCONFIGURED = {
  configured: false,
  reason: "missing-model",
  baseUrl: "http://localhost:20128/v1",
  model: "",
} as const;

function designBody(url = "https://sample.example/design", settings: Record<string, unknown> = {}) {
  return {
    url,
    mode: "design" as const,
    settings: {
      viewport: "desktop",
      theme: "auto",
      depth: "standard",
      focus: "complete",
      codeReference: "both",
      ...settings,
    },
  };
}

function viewFor(options: CaptureSessionOptions): CaptureSessionResult {
  const view = structuredClone(FIXTURE);
  view.sourceUrl = options.url;
  view.capturedAt = "2026-12-20T00:00:00.000Z";
  view.viewport = options.viewport ?? { width: 1440, height: 900 };
  view.colorScheme =
    options.colorScheme === "light" || options.colorScheme === "dark"
      ? options.colorScheme
      : "auto";
  for (const element of view.elements) {
    if (view.colorScheme === "dark") {
      element.properties["background-color"] = "rgb(0, 0, 0)";
      element.properties.color = "rgb(255, 255, 255)";
    }
    if (view.viewport.width < 500) {
      if (element.role === "cta") element.properties["border-radius"] = "16px";
      if (element.role === "h1") element.properties["font-size"] = "32px";
    }
  }
  return captureResult(options.url, {
    title: "Acme Design Fixture",
    finalUrl: options.url,
    viewport: view.viewport,
    evidence: view,
  });
}

describe("Generate DESIGN.md production registration", () => {
  it("registers all four production handlers", async () => {
    const registry = createProductionHandlerRegistry();
    expect(registry.has("design")).toBe(true);
    expect(registry.has("html")).toBe(true);
    expect(registry.has("images")).toBe(true);
    expect(registry.has("crawl")).toBe(true);
    expect(registry.get("crawl")).toBeTypeOf("function");
    const modes = describeScrapeModes(registeredModeRegistrations(registry));
    expect(
      modes
        .filter((mode) => mode.available)
        .map((mode) => mode.mode)
        .sort(),
    ).toEqual(["crawl", "design", "html", "images"]);

    const userId = await fixture.owner();
    const design = await submitScrapeJob({
      db: connection.db,
      registry,
      userId,
      body: designBody(),
    });
    expect(design).toMatchObject({ mode: "design", status: "queued" });
    const secondUser = await fixture.owner();
    const html = await submitScrapeJob({
      db: connection.db,
      registry,
      userId: secondUser,
      body: { url: "https://sample.example/html", mode: "html" },
    });
    expect(html).toMatchObject({ mode: "html", status: "queued" });
  });
});

describe("Generate DESIGN.md worker lifecycle", () => {
  it("captures every requested view, persists evidence and document, and enforces ownership", async () => {
    const userId = await fixture.owner();
    const stranger = await fixture.owner();
    const fs = await fixture.store();
    const recorded: Array<{
      viewport?: { width: number; height: number };
      colorScheme?: string;
      evidence?: string;
      status?: string;
    }> = [];
    let jobId = "";
    const handler = createDesignExtractionHandler({
      generate: { aiConfig: UNCONFIGURED },
      capture: async (_browser, options) => {
        recorded.push({
          ...(options.viewport ? { viewport: options.viewport } : {}),
          ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}),
          ...(options.evidence ? { evidence: options.evidence } : {}),
          status: (await fixture.readJob(jobId)).status,
        });
        return viewFor(options);
      },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: designBody("https://sample.example/design", {
        viewport: "both",
        theme: "both",
        depth: "detailed",
        focus: "visual-tokens",
        codeReference: "css",
      }),
    });
    jobId = submitted.id;
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
    });
    await waitFor(async () => (await fixture.readJob(jobId)).status === "completed", {
      timeoutMs: 30_000,
    });
    controller.abort();
    await loop.done;

    expect(recorded).toHaveLength(4);
    expect(recorded.map((entry) => [entry.viewport?.width, entry.colorScheme])).toEqual([
      [1440, "light"],
      [1440, "dark"],
      [390, "light"],
      [390, "dark"],
    ]);
    expect(recorded.every((entry) => entry.evidence === "detailed")).toBe(true);
    expect(recorded.every((entry) => entry.status === "capturing")).toBe(true);

    const row = await fixture.readJob(jobId);
    expect(row).toMatchObject({
      status: "completed",
      title: "Acme Design Fixture",
      jobToken: null,
      leaseExpiresAt: null,
    });
    const metadata = row.metadata;
    expect(metadata).toMatchObject({
      mode: "design",
      stage: "completed",
      progress: 100,
      viewport: { width: 1440, height: 900 },
      captureMode: "design-browser",
      designModelVersion: 3,
      designDocumentVersion: 1,
      aiEnrichment: "unavailable",
      aiEnrichmentCause: "unconfigured",
    });
    expect(metadata.activity).toContain("Saving");
    expect(metadata.designSettings).toMatchObject({
      viewport: "both",
      theme: "both",
      depth: "detailed",
      focus: "visual-tokens",
      codeReference: "css",
    });
    expect(metadata.visualEvidence?.viewport).toEqual({ width: 1440, height: 900 });
    expect(metadata.visualEvidence?.settings).toMatchObject({ viewport: "both", theme: "both" });
    expect(metadata.visualEvidence?.additionalViews).toHaveLength(3);
    expect(metadata.visualEvidence?.additionalViews?.map((view) => view.colorScheme)).toEqual([
      "dark",
      "light",
      "dark",
    ]);
    expect(metadata.visualEvidence?.additionalViews?.[1]?.viewport).toEqual({
      width: 390,
      height: 844,
    });
    expect(
      metadata.visualEvidence?.limitations.some((note) =>
        note.includes("Theme capture sets only the browser prefers-color-scheme preference"),
      ),
    ).toBe(true);

    const detail = await readScrapeDetail(connection.db, { scrapeId: jobId, userId });
    expect(detail.document?.designMd).toContain("# Acme Design Fixture - Style Reference");
    expect(detail.document?.designLanguage?.views).toHaveLength(4);
    expect(detail.document?.designMd).not.toContain("This document combines 4 captures.");
    expect(detail.document?.designMd).not.toContain("## Component Specifications");
    expect(detail.document?.designMd).toContain(":root {");
    expect(detail.document?.designMd).not.toContain("@theme");
    expect(detail.document?.modelVersion).toBe(3);
    expect(validateDesignMd(detail.document?.designMd ?? "")).toEqual([]);
    const language = detail.document?.designLanguage;
    if (!language) throw new Error("Expected persisted canonical design language");
    const projected = projectDesignLanguage(language, "Acme");
    if (!projected) throw new Error("Expected token projection");
    const inspector = inspectorFromModel(projected, "observed");
    expect(detail.metadata.visualEvidence).toBeUndefined();
    expect(detail.metadata.hasDesignEvidence).toBe(true);
    expect(inspector?.verification).toBe("observed");
    expect(inspector?.colors.length).toBeGreaterThan(0);
    const parsedSnapshot = parseScrapeStatusResponse({ scrape: detail });
    expect(parsedSnapshot?.document?.designMd).toBe(detail.document?.designMd);

    await expect(
      readScrapeDetail(connection.db, { scrapeId: jobId, userId: stranger }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const history = await loadScrapeHistoryPage(
      connection.db,
      userId,
      parseScrapeHistorySearch({ pageSize: 10 }),
    );
    expect(history.items.items).toEqual([
      expect.objectContaining({
        id: jobId,
        title: "Acme Design Fixture",
        mode: "design",
        status: "completed",
      }),
    ]);
    expect(await deleteScrapeHistoryEntry(connection.db, fs, userId, jobId)).toBe(true);
    await expect(
      readScrapeDetail(connection.db, { scrapeId: jobId, userId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(deleteScrapeHistoryItem(connection.db, stranger, jobId)).resolves.toBe(false);
  }, 60_000);

  it("classifies missing evidence, invalid evidence and capture failures truthfully", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    let mode: "missing" | "invalid" | "denied" = "missing";
    const handler = createDesignExtractionHandler({
      generate: { aiConfig: UNCONFIGURED },
      capture: async (_browser, options) => {
        if (mode === "denied") throw new ExtractionError("WEBSITE_ACCESS_DENIED");
        if (mode === "invalid") {
          const bad = structuredClone(FIXTURE);
          const first = bad.elements[0];
          if (first) first.width = 0;
          return captureResult(options.url, { evidence: bad });
        }
        return captureResult(options.url);
      },
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
    });
    const cases = [
      { mode: "missing" as const, code: "NO_ANALYZABLE_CONTENT" },
      { mode: "invalid" as const, code: "CAPTURE_FAILED" },
      { mode: "denied" as const, code: "WEBSITE_ACCESS_DENIED" },
    ];
    for (const entry of cases) {
      mode = entry.mode;
      const submitted = await submitScrapeJob({
        db: connection.db,
        registry: createHandlerRegistry({ design: handler }),
        userId,
        body: designBody(`https://sample.example/${entry.mode}`),
      });
      await waitFor(async () => (await fixture.readJob(submitted.id)).status === "failed", {
        timeoutMs: 10_000,
      });
      const row = await fixture.readJob(submitted.id);
      expect(row.metadata).toMatchObject({
        errorDetail: entry.code,
        stage: "failed",
        failedAtStage: "capturing",
        mode: "design",
      });
      const documents = await connection.db
        .select()
        .from(scrapeDocuments)
        .where(eq(scrapeDocuments.scrapeId, submitted.id));
      expect(documents).toHaveLength(0);
    }
    controller.abort();
    await loop.done;
  }, 30_000);

  it("aborts a real capture timeout as JOB_TIMEOUT with no persisted document", async () => {
    const userId = await fixture.owner();
    const fs = await fixture.store();
    let observedAbort = false;
    const handler = createDesignExtractionHandler({
      generate: { aiConfig: UNCONFIGURED },
      capture: async (_browser, options) => {
        await new Promise<void>((resolve) => {
          options.signal?.addEventListener(
            "abort",
            () => {
              observedAbort = true;
              resolve();
            },
            { once: true },
          );
        });
        throw new ExtractionError("JOB_TIMEOUT");
      },
    });
    const submitted = await submitScrapeJob({
      db: connection.db,
      registry: createHandlerRegistry({ design: handler }),
      userId,
      body: designBody("https://sample.example/slow"),
    });
    const { loop, controller } = await fixture.startLoop({
      handlers: { design: handler },
      store: fs,
      jobTimeoutMs: 500,
    });
    await waitFor(async () => (await fixture.readJob(submitted.id)).status === "failed", {
      timeoutMs: 15_000,
    });
    controller.abort();
    await loop.done;
    expect(observedAbort).toBe(true);
    const row = await fixture.readJob(submitted.id);
    expect(row.metadata).toMatchObject({
      errorDetail: "JOB_TIMEOUT",
      failedAtStage: "capturing",
    });
    const documents = await connection.db
      .select()
      .from(scrapeDocuments)
      .where(eq(scrapeDocuments.scrapeId, submitted.id));
    expect(documents).toHaveLength(0);
  }, 30_000);
});
