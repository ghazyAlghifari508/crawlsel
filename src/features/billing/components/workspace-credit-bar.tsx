import { Link } from "@tanstack/react-router";
import { estimateExtractionCredits } from "~/features/billing/catalog";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { AnySettings } from "~/features/scrape/types/parameter-spec";
import type { ScrapeMode } from "~/features/scrape/types/status";

export function WorkspaceCostEstimateLine({
  mode,
  settings,
  billing,
}: {
  mode: ScrapeMode;
  settings: AnySettings;
  billing: WorkspaceBillingSnapshot | null;
}) {
  const maxPages = typeof settings.maxPages === "number" ? settings.maxPages : 1;
  const estimate = estimateExtractionCredits(
    mode === "crawl" ? { mode: "crawl", maxPages } : { mode },
  );
  const creditsLabel =
    estimate.kind === "per_page"
      ? `Up to ${estimate.reservedCredits} ${estimate.reservedCredits === 1 ? "credit" : "credits"}`
      : `${estimate.reservedCredits} ${estimate.reservedCredits === 1 ? "credit" : "credits"}`;
  const tooltip =
    estimate.kind === "per_page"
      ? "1 credit per completed page; unused credits returned."
      : estimate.includesEnrichment
        ? "Includes AI enrichment when available"
        : undefined;

  const exceedsPages = billing !== null && mode === "crawl" && maxPages > billing.maxPagesPerCrawl;
  const lowCredits = billing !== null && billing.availableCredits < estimate.reservedCredits;

  return (
    <div className="workspace-cost-line">
      <span title={tooltip}>{creditsLabel}</span>
      {exceedsPages && billing ? (
        <Link to="/pricing" className="inline-link">
          Exceeds {billing.planName} cap ({billing.maxPagesPerCrawl} pages) — upgrade plan
        </Link>
      ) : lowCredits && billing ? (
        <Link to="/pricing" className="inline-link">
          Need {estimate.reservedCredits} credits ({billing.availableCredits} available) — view
          plans
        </Link>
      ) : null}
    </div>
  );
}
