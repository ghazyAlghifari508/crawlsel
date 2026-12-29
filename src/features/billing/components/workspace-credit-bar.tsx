import { Link } from "@tanstack/react-router";
import { EXTRACTION_CREDIT_COSTS, estimateExtractionCredits } from "~/features/billing/catalog";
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
  const perPage = EXTRACTION_CREDIT_COSTS.crawl.creditsPerPage;
  const creditsLabel =
    estimate.kind === "per_page"
      ? `Reserves ${estimate.reservedCredits} credits for up to ${maxPages} ${maxPages === 1 ? "page" : "pages"} (${perPage} ${perPage === 1 ? "credit" : "credits"} per completed page; unused credits returned)`
      : `${estimate.reservedCredits} ${estimate.reservedCredits === 1 ? "credit" : "credits"}`;

  const exceedsPages = billing !== null && mode === "crawl" && maxPages > billing.maxPagesPerCrawl;
  const lowCredits = billing !== null && billing.availableCredits < estimate.reservedCredits;

  return (
    <div className="workspace-cost-line">
      <span
        title={estimate.includesEnrichment ? "Includes AI enrichment when available" : undefined}
      >
        {creditsLabel}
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
