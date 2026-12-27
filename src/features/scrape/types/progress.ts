import { copy } from "~/config/copy";
import type { ScrapeMetadata } from "~/db/schema";
import type { ScrapeStatusSnapshot } from "./detail";
import type { ScrapeMode, ScrapeStatus } from "./status";

export type ProgressStageState = "done" | "active" | "pending" | "failed" | "unavailable";
export type ProgressSummaryTone = "queued" | "running" | "done" | "failed";

interface ProgressFact {
  readonly label: string;
  readonly value: number;
}

export interface StageView {
  readonly key: string;
  readonly status: ScrapeStatus;
  readonly label: string;
  readonly state: ProgressStageState;
  readonly description?: string;
  readonly facts?: readonly ProgressFact[];
  readonly factsLabel?: string;
}

export interface ProgressPresentation {
  readonly stages: StageView[];
  readonly summaryLabel: string;
  readonly summaryTone: ProgressSummaryTone;
  readonly announcement: string;
}

interface StageDefinition {
  readonly key: string;
  readonly status: ScrapeStatus;
  readonly label: string;
}

const WAITING_STAGE: StageDefinition = {
  key: "queued",
  status: "queued",
  label: copy.progress.stages.waiting,
};

const CAPTURING_STAGE: StageDefinition = {
  key: "capturing",
  status: "capturing",
  label: copy.progress.stages.capturingPage,
};

const SAVING_STAGE: StageDefinition = {
  key: "saving",
  status: "saving",
  label: copy.progress.stages.saving,
};

const MODE_STAGES: Record<ScrapeMode, readonly StageDefinition[]> = {
  html: [
    WAITING_STAGE,
    CAPTURING_STAGE,
    {
      key: "extracting",
      status: "extracting",
      label: copy.progress.stages.extractingHtml,
    },
    SAVING_STAGE,
  ],
  design: [
    WAITING_STAGE,
    CAPTURING_STAGE,
    {
      key: "extracting",
      status: "extracting",
      label: copy.progress.stages.analyzingDesign,
    },
    {
      key: "generating",
      status: "generating",
      label: copy.progress.stages.generatingDesign,
    },
    {
      key: "ai-enrichment",
      status: "generating",
      label: copy.progress.stages.aiEnrichment,
    },
    SAVING_STAGE,
  ],
  images: [
    WAITING_STAGE,
    CAPTURING_STAGE,
    {
      key: "extracting",
      status: "extracting",
      label: copy.progress.stages.collectingImages,
    },
  ],
  crawl: [
    WAITING_STAGE,
    {
      key: "capturing",
      status: "capturing",
      label: copy.progress.stages.crawlingWebsite,
    },
  ],
};

function controlledActivity(metadata: ScrapeMetadata, prefix: string): string | undefined {
  const activity = metadata.activity;
  if (typeof activity !== "string") return undefined;
  const trimmed = activity.trim();
  if (trimmed.length === 0 || trimmed.length > 140 || !trimmed.startsWith(prefix)) return undefined;
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function stageKeyForStatus(
  status: ScrapeStatus,
  mode: ScrapeMode,
  metadata: ScrapeMetadata,
): string {
  if (
    status === "generating" &&
    mode === "design" &&
    typeof metadata.activity === "string" &&
    metadata.activity.trim().startsWith("AI enrichment")
  ) {
    return "ai-enrichment";
  }
  return status;
}

function activeDescription(current: ScrapeStatusSnapshot, activeKey: string): string | undefined {
  if (activeKey === "queued") return copy.progress.descriptions.waiting;

  if (current.mode === "html") {
    if (activeKey === "capturing") return copy.progress.descriptions.htmlCapturing;
    if (activeKey === "extracting") return copy.progress.descriptions.htmlExtracting;
    if (activeKey === "saving") return copy.progress.descriptions.htmlSaving;
  }

  if (current.mode === "design") {
    if (activeKey === "capturing") {
      return (
        controlledActivity(current.metadata, "Capturing ") ??
        copy.progress.descriptions.designCapturing
      );
    }
    if (activeKey === "extracting") return copy.progress.descriptions.designAnalyzing;
    if (activeKey === "generating") return copy.progress.descriptions.designGenerating;
    if (activeKey === "ai-enrichment") return copy.progress.descriptions.designAiEnrichment;
    if (activeKey === "saving") return copy.progress.descriptions.designSaving;
  }

  if (current.mode === "images") {
    if (activeKey === "capturing") return copy.progress.descriptions.imagesCapturing;
    if (activeKey === "extracting") return copy.progress.descriptions.imagesCollecting;
  }

  if (current.mode === "crawl" && activeKey === "capturing") {
    return copy.progress.descriptions.crawlCrawling;
  }

  return undefined;
}

function imageFacts(metadata: ScrapeMetadata): ProgressFact[] {
  const entries: Array<{ label: string; value: number | undefined }> = [
    { label: copy.imagesProgress.discovered, value: metadata.discoveredImages },
    { label: copy.imagesProgress.processed, value: metadata.processedImages },
    { label: copy.imagesProgress.stored, value: metadata.savedImages },
    { label: copy.imagesProgress.failed, value: metadata.failedResources },
    { label: copy.imagesProgress.pending, value: metadata.pendingImages },
  ];
  return entries.flatMap(({ label, value }) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? [{ label, value }] : [],
  );
}

function crawlFacts(current: ScrapeStatusSnapshot): ProgressFact[] {
  const pages = current.pages;
  const hasPages = pages.length > 0;
  const discovered = hasPages ? pages.length : current.metadata.discoveredPages;
  const processed = hasPages
    ? pages.filter((page) => page.status !== "queued").length
    : current.metadata.visitedPages;
  const limit = current.crawlScope?.maxPages;
  const facts: ProgressFact[] = [];
  if (typeof discovered === "number" && Number.isFinite(discovered) && discovered >= 0) {
    facts.push({ label: copy.crawlProgress.discovered, value: discovered });
  }
  if (typeof processed === "number" && Number.isFinite(processed) && processed >= 0) {
    facts.push({ label: copy.crawlProgress.processed, value: processed });
  }
  if (typeof limit === "number" && Number.isFinite(limit) && limit >= 0) {
    facts.push({ label: copy.crawlProgress.pageLimit, value: limit });
  }
  return facts;
}

function activeFacts(
  current: ScrapeStatusSnapshot,
  activeKey: string,
): Pick<StageView, "facts" | "factsLabel"> {
  if (current.mode === "images" && activeKey === "extracting") {
    const facts = imageFacts(current.metadata);
    if (facts.length > 0) return { facts, factsLabel: copy.imagesProgress.label };
  }
  if (current.mode === "crawl" && activeKey === "capturing") {
    const facts = crawlFacts(current);
    if (facts.length > 0) return { facts, factsLabel: copy.crawlProgress.label };
  }
  return {};
}

/**
 * Maps the persisted job status and observable metadata onto the compact
 * progress interface. Backend status stays the source of truth; presentation
 * never advances stages from elapsed time or fabricated percentages.
 */
export function buildProgressView(current: ScrapeStatusSnapshot): ProgressPresentation {
  const definitions = MODE_STAGES[current.mode];
  const { status, metadata } = current;
  const failedStatus = metadata.failedAtStage ?? "queued";
  const failedKey = stageKeyForStatus(failedStatus, current.mode, metadata);
  const rawFailedIndex = definitions.findIndex((stage) => stage.key === failedKey);
  const failedIndex = Math.max(0, rawFailedIndex);
  const activeKey = stageKeyForStatus(status, current.mode, metadata);
  const rawActiveIndex = definitions.findIndex((stage) => stage.key === activeKey);
  const activeIndex = Math.max(0, rawActiveIndex);

  const states: ProgressStageState[] = definitions.map((_, index) => {
    if (status === "completed") return "done";
    if (status === "failed") {
      if (index < failedIndex) return "done";
      if (index === failedIndex) return "failed";
      return "pending";
    }
    if (index < activeIndex) return "done";
    if (index === activeIndex) return "active";
    return "pending";
  });

  const aiIndex = definitions.findIndex((stage) => stage.key === "ai-enrichment");
  if (
    aiIndex >= 0 &&
    (status === "saving" ||
      status === "completed" ||
      (status === "failed" && failedStatus === "saving"))
  ) {
    if (metadata.aiEnrichment === "unavailable") states[aiIndex] = "unavailable";
    else if (metadata.aiEnrichment === "applied") states[aiIndex] = "done";
  }

  const activeStageIndex = states.indexOf("active");
  const failedStageIndex = states.indexOf("failed");
  let summaryLabel: string;
  let summaryTone: ProgressSummaryTone;
  if (status === "completed") {
    summaryLabel = definitions[definitions.length - 1]?.label ?? "";
    summaryTone = "done";
  } else if (status === "failed") {
    summaryLabel = definitions[failedStageIndex]?.label ?? definitions[0]?.label ?? "";
    summaryTone = "failed";
  } else {
    summaryLabel = definitions[activeStageIndex]?.label ?? definitions[0]?.label ?? "";
    summaryTone = status === "queued" ? "queued" : "running";
  }

  const stages: StageView[] = definitions.map((definition, index) => {
    const state = states[index] ?? "pending";
    const isActive = state === "active";
    const description =
      definition.key === "ai-enrichment" && state === "unavailable"
        ? copy.progress.descriptions.designAiUnavailable
        : isActive
          ? activeDescription(current, definition.key)
          : undefined;
    const context = isActive ? activeFacts(current, definition.key) : {};
    const facts = context.facts && context.facts.length > 0 ? context.facts : undefined;
    return {
      key: definition.key,
      status: definition.status,
      label: definition.label,
      state,
      ...(description ? { description } : {}),
      ...(facts
        ? { facts, ...(context.factsLabel ? { factsLabel: context.factsLabel } : {}) }
        : {}),
    };
  });

  const unavailable = stages.find((stage) => stage.state === "unavailable");
  const announcement = unavailable
    ? `${summaryLabel}. ${copy.progress.descriptions.designAiUnavailable}`
    : summaryLabel;

  return { stages, summaryLabel, summaryTone, announcement };
}
