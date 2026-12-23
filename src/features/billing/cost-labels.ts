import { EXTRACTION_CREDIT_COSTS } from "~/features/billing/catalog";
import type { ScrapeMode } from "~/features/scrape/types/status";

/** One human label for an extraction's credit cost, from the canonical catalog. */
export function extractionCostLabel(mode: ScrapeMode): string {
  const cost = EXTRACTION_CREDIT_COSTS[mode];
  if (cost.mode === "crawl") {
    return `${cost.creditsPerPage} credit per completed page`;
  }
  return `${cost.credits} credits`;
}
