import type { CreditLedgerItem } from "~/features/billing/types";
import type { ScrapeMode } from "~/features/scrape/types/status";

export function formatBillingDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatUtcTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  });
}

const workflowNames: Record<ScrapeMode, string> = {
  html: "HTML extraction",
  images: "Image extraction",
  design: "DESIGN.md extraction",
  crawl: "Website crawl",
};

export function describeCreditActivity(item: CreditLedgerItem): { title: string; credits: string } {
  const workflow = item.scrapeMode ? workflowNames[item.scrapeMode] : "Extraction";
  const available = item.availableDelta.toLocaleString("en-US", { signDisplay: "exceptZero" });
  switch (item.entryType) {
    case "reservation":
      return { title: `${workflow} · credits reserved`, credits: `${available} available` };
    case "consumption":
      return {
        title: `${workflow} · credits used`,
        credits: `${item.consumedDelta.toLocaleString("en-US")} used from reservation`,
      };
    case "release":
      return { title: `${workflow} · unused credits returned`, credits: `${available} available` };
    case "allocation":
      return { title: "Credit allocation", credits: `${available} available` };
    case "admin_adjustment":
      return { title: "Credit adjustment", credits: `${available} available` };
  }
}
