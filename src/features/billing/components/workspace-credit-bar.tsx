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

  const exceedsPages = billing !== null && mode === "crawl" && maxPages > billing.maxPagesPerCrawl;
  const lowCredits = billing !== null && billing.availableCredits < estimate.reservedCredits;

  return (
    <div className="workspace-cost-line">
      <span>
        {estimate.kind === "per_page"
          ? `Reserves ${estimate.reservedCredits} credits for up to ${maxPages} ${maxPages === 1 ? "page" : "pages"} (1 credit per completed page; unused credits returned)`
          : `Estimated cost: ${estimate.reservedCredits} credits${estimate.includesEnrichment ? " (includes AI enrichment when available)" : ""}`}
      </span>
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
