import type { ScrapeMode, ScrapeStatus } from "./status";
import { scrapeProgressForStatus } from "./status";

const SCRAPE_STAGE_LABELS: Record<ScrapeStatus, string> = {
  queued: "Queued",
  capturing: "Capturing the page",
  extracting: "Extracting content",
  generating: "Generating the document",
  saving: "Saving results",
  completed: "Completed",
  failed: "Stopped",
};

// Descriptions are scoped per mode so a stage never explains work this mode
// does not perform.
const STAGE_DESCRIPTIONS: Record<ScrapeMode, Partial<Record<ScrapeStatus, string>>> = {
  design: {
    queued: "Request accepted and waiting for a worker",
    capturing: "Loading the page and capturing views",
    extracting: "Measuring styles and components",
    generating: "Writing DESIGN.md from the measurements",
    saving: "Storing DESIGN.md and supporting results",
    completed: "DESIGN.md is ready to open",
  },
  html: {
    queued: "Request accepted and waiting for a worker",
    capturing: "Loading the page and copying its structure",
    extracting: "Reading stylesheets and page assets",
    saving: "Storing the HTML and supporting resources",
    completed: "The HTML result is ready to open",
  },
  images: {
    queued: "Request accepted and waiting for a worker",
    capturing: "Loading the page and finding images",
    extracting: "Checking and storing images",
    completed: "The stored images are ready to open",
  },
  crawl: {
    queued: "Request accepted and waiting for a worker",
    capturing: "Opening pages and following links",
    completed: "The page inventory is ready to open",
  },
};

function scrapeStagesForMode(mode: ScrapeMode): ScrapeStatus[] {
  if (mode === "design") {
    return ["queued", "capturing", "extracting", "generating", "saving", "completed"];
  }
  if (mode === "html") return ["queued", "capturing", "extracting", "saving", "completed"];
  if (mode === "images") return ["queued", "capturing", "extracting", "completed"];
  return ["queued", "capturing", "completed"];
}

type StageState = "done" | "active" | "pending" | "failed";

export interface StageView {
  status: ScrapeStatus;
  label: string;
  description: string;
  state: StageState;
}

/** Derives the stepper from the real persisted status, never from a timer. */
export function buildStageViews(
  status: ScrapeStatus,
  mode: ScrapeMode,
  failedAtStage?: ScrapeStatus | null,
): StageView[] {
  const stages = scrapeStagesForMode(mode);
  const currentIndex = stages.indexOf(status);
  const failedIndex = failedAtStage ? stages.indexOf(failedAtStage) : -1;
  return stages.map((stage, index) => {
    const state: StageState =
      status === "failed" && index === Math.max(failedIndex, 0)
        ? "failed"
        : status === "completed"
          ? "done"
          : currentIndex >= 0 && index < currentIndex
            ? "done"
            : index === currentIndex
              ? "active"
              : "pending";
    return {
      status: stage,
      label: SCRAPE_STAGE_LABELS[stage],
      description: STAGE_DESCRIPTIONS[mode][stage] ?? "This stage does not apply to this mode",
      state,
    };
  });
}

export function progressPercent(status: ScrapeStatus, mode: ScrapeMode): number {
  return scrapeProgressForStatus(status, mode);
}

/** Honest elapsed time from the persisted stage timestamp, or null when unknown. */
export function elapsedLabel(
  startedAt: string | null | undefined,
  now: number,
  terminalAt?: string | null,
): string | null {
  if (!startedAt) return null;
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start)) return null;
  const end = terminalAt ? Date.parse(terminalAt) : now;
  if (!Number.isFinite(end)) return null;
  const seconds = Math.max(0, Math.floor((end - start) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
