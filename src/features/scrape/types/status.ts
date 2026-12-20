export const SCRAPE_MODES = ["design", "html", "crawl", "images"] as const;

export type ScrapeMode = (typeof SCRAPE_MODES)[number];

export const SCRAPE_STATUSES = [
  "queued",
  "capturing",
  "extracting",
  "generating",
  "saving",
  "completed",
  "failed",
] as const;

export type ScrapeStatus = (typeof SCRAPE_STATUSES)[number];

export const ACTIVE_SCRAPE_STATUSES = [
  "queued",
  "capturing",
  "extracting",
  "generating",
  "saving",
] as const;

export type ActiveScrapeStatus = (typeof ACTIVE_SCRAPE_STATUSES)[number];

const TERMINAL_SCRAPE_STATUSES = ["completed", "failed"] as const;

export type TerminalScrapeStatus = (typeof TERMINAL_SCRAPE_STATUSES)[number];

const ACTIVE_STATUS_SET: Record<ActiveScrapeStatus, true> = {
  queued: true,
  capturing: true,
  extracting: true,
  generating: true,
  saving: true,
};

const TERMINAL_STATUS_SET: Record<TerminalScrapeStatus, true> = {
  completed: true,
  failed: true,
};

export function isActiveScrapeStatus(status: string): status is ActiveScrapeStatus {
  return ACTIVE_STATUS_SET[status as ActiveScrapeStatus] === true;
}

export function isTerminalScrapeStatus(status: string): status is TerminalScrapeStatus {
  return TERMINAL_STATUS_SET[status as TerminalScrapeStatus] === true;
}

const ALLOWED_STATUS_TRANSITIONS: Record<ScrapeStatus, ReadonlyArray<ScrapeStatus>> = {
  queued: ["capturing", "failed"],
  capturing: ["extracting", "generating", "saving", "completed", "failed"],
  extracting: ["generating", "saving", "completed", "failed"],
  generating: ["saving", "completed", "failed"],
  saving: ["completed", "failed"],
  completed: [],
  failed: ["queued"],
};

export function canTransitionScrapeStatus(from: ScrapeStatus, to: ScrapeStatus): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

export function scrapeProgressForStatus(
  status: ScrapeStatus | string,
  mode: ScrapeMode = "design",
): number {
  if (mode === "html") {
    switch (status) {
      case "queued":
        return 15;
      case "capturing":
        return 40;
      case "extracting":
        return 75;
      case "saving":
        return 95;
      case "completed":
        return 100;
      case "failed":
        return 0;
      default:
        return 0;
    }
  }
  switch (status) {
    case "queued":
      return 10;
    case "capturing":
      return 30;
    case "extracting":
      return 55;
    case "generating":
      return 80;
    case "saving":
      return 95;
    case "completed":
      return 100;
    case "failed":
      return 0;
    default:
      return 0;
  }
}
