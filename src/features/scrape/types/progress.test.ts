import { describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import type { ScrapeStatusSnapshot } from "./detail";
import { buildProgressView, type StageView } from "./progress";
import type { ScrapeMode, ScrapeStatus } from "./status";

function snapshot(
  mode: ScrapeMode,
  status: ScrapeStatus,
  metadata: ScrapeStatusSnapshot["metadata"] = {},
  overrides: Partial<ScrapeStatusSnapshot> = {},
): ScrapeStatusSnapshot {
  return {
    id: "scrape-1",
    sourceUrl: "https://example.com/gallery",
    domain: "example.com",
    title: null,
    mode,
    status,
    metadata: { mode, stage: status, ...metadata },
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:05.000Z",
    artifacts: [],
    images: [],
    pages: [],
    crawlScope: null,
    document: null,
    ...overrides,
  };
}

function stage(stages: readonly StageView[], key: string): StageView | undefined {
  return stages.find((entry) => entry.key === key);
}

describe("extraction progress presentation mapping", () => {
  it("keeps queued jobs waiting for a worker in every mode", () => {
    for (const mode of ["html", "design", "images", "crawl"] as const) {
      const progress = buildProgressView(snapshot(mode, "queued"));
      expect(progress.summaryLabel).toBe(copy.progress.stages.waiting);
      expect(progress.summaryTone).toBe("queued");
      expect(
        progress.stages.filter((entry) => entry.state === "active").map((entry) => entry.key),
      ).toEqual(["queued"]);
      expect(progress.stages.some((entry) => entry.state === "done")).toBe(false);
      expect(stage(progress.stages, "queued")?.description).toBe(
        copy.progress.descriptions.waiting,
      );
      expect(progress.stages.some((entry) => entry.facts?.length)).toBe(false);
    }
  });

  it("uses only lifecycle stages supported by each mode", () => {
    expect(
      buildProgressView(snapshot("html", "capturing")).stages.map((entry) => entry.key),
    ).toEqual(["queued", "capturing", "extracting", "saving"]);
    expect(
      buildProgressView(snapshot("design", "extracting")).stages.map((entry) => entry.key),
    ).toEqual(["queued", "capturing", "extracting", "generating", "ai-enrichment", "saving"]);
    expect(
      buildProgressView(snapshot("images", "capturing")).stages.map((entry) => entry.key),
    ).toEqual(["queued", "capturing", "extracting"]);
    expect(
      buildProgressView(snapshot("crawl", "capturing")).stages.map((entry) => entry.key),
    ).toEqual(["queued", "capturing"]);
  });

  it("maps running stages and shows supporting copy only for the active stage", () => {
    const html = buildProgressView(snapshot("html", "extracting"));
    expect(html.summaryLabel).toBe(copy.progress.stages.extractingHtml);
    expect(html.summaryTone).toBe("running");
    expect(stage(html.stages, "capturing")?.state).toBe("done");
    expect(stage(html.stages, "extracting")?.state).toBe("active");
    expect(stage(html.stages, "extracting")?.description).toBe(
      copy.progress.descriptions.htmlExtracting,
    );
    expect(stage(html.stages, "saving")?.state).toBe("pending");
    expect(stage(html.stages, "saving")?.description).toBeUndefined();
    expect(stage(html.stages, "queued")?.description).toBeUndefined();

    const images = buildProgressView(
      snapshot("images", "extracting", {
        discoveredImages: 3,
        processedImages: 1,
        savedImages: 1,
        failedResources: 1,
        pendingImages: 1,
      }),
    );
    expect(images.summaryLabel).toBe(copy.progress.stages.collectingImages);
    expect(stage(images.stages, "extracting")?.facts).toEqual([
      { label: copy.imagesProgress.discovered, value: 3 },
      { label: copy.imagesProgress.processed, value: 1 },
      { label: copy.imagesProgress.stored, value: 1 },
      { label: copy.imagesProgress.failed, value: 1 },
      { label: copy.imagesProgress.pending, value: 1 },
    ]);
    expect(stage(images.stages, "extracting")?.factsLabel).toBe(copy.imagesProgress.label);

    const crawl = buildProgressView(
      snapshot(
        "crawl",
        "capturing",
        { discoveredPages: 4, visitedPages: 2 },
        {
          crawlScope: {
            maxPages: 20,
            maxDepth: 2,
            followSubdomains: false,
            urlRegex: "",
          },
        },
      ),
    );
    expect(crawl.summaryLabel).toBe(copy.progress.stages.crawlingWebsite);
    expect(stage(crawl.stages, "capturing")?.description).toBe(
      copy.progress.descriptions.crawlCrawling,
    );
    expect(stage(crawl.stages, "capturing")?.facts).toEqual([
      { label: copy.crawlProgress.discovered, value: 4 },
      { label: copy.crawlProgress.processed, value: 2 },
      { label: copy.crawlProgress.pageLimit, value: 20 },
    ]);
  });

  it("keeps deterministic DESIGN.md generation distinct from optional AI enrichment", () => {
    const generating = buildProgressView(
      snapshot("design", "generating", {
        activity: "Generating DESIGN.md from the measured design model",
      }),
    );
    expect(generating.summaryLabel).toBe(copy.progress.stages.generatingDesign);
    expect(stage(generating.stages, "generating")?.state).toBe("active");
    expect(stage(generating.stages, "ai-enrichment")?.state).toBe("pending");

    const aiRunning = buildProgressView(
      snapshot("design", "generating", {
        activity: "AI enrichment is analyzing the measured design model",
      }),
    );
    expect(aiRunning.summaryLabel).toBe(copy.progress.stages.aiEnrichment);
    expect(stage(aiRunning.stages, "generating")?.state).toBe("done");
    expect(stage(aiRunning.stages, "ai-enrichment")?.state).toBe("active");

    const aiUnavailable = buildProgressView(
      snapshot("design", "saving", { aiEnrichment: "unavailable" }),
    );
    expect(aiUnavailable.summaryLabel).toBe(copy.progress.stages.saving);
    expect(stage(aiUnavailable.stages, "ai-enrichment")?.state).toBe("unavailable");
    expect(stage(aiUnavailable.stages, "ai-enrichment")?.description).toBe(
      copy.progress.descriptions.designAiUnavailable,
    );
    expect(stage(aiUnavailable.stages, "saving")?.state).toBe("active");
    expect(aiUnavailable.announcement).toContain(copy.progress.descriptions.designAiUnavailable);

    const aiApplied = buildProgressView(snapshot("design", "saving", { aiEnrichment: "applied" }));
    expect(stage(aiApplied.stages, "ai-enrichment")?.state).toBe("done");
  });

  it("ignores stale enrichment metadata when a failed design job is requeued", () => {
    const requeued = buildProgressView(
      snapshot("design", "queued", { aiEnrichment: "unavailable" }),
    );
    expect(stage(requeued.stages, "ai-enrichment")?.state).toBe("pending");
    expect(stage(requeued.stages, "queued")?.state).toBe("active");
  });

  it("marks the failed stage without completing later stages", () => {
    const failed = buildProgressView(snapshot("html", "failed", { failedAtStage: "extracting" }));
    expect(failed.summaryTone).toBe("failed");
    expect(failed.summaryLabel).toBe(copy.progress.stages.extractingHtml);
    expect(failed.stages.map((entry) => [entry.key, entry.state])).toEqual([
      ["queued", "done"],
      ["capturing", "done"],
      ["extracting", "failed"],
      ["saving", "pending"],
    ]);
  });
});
