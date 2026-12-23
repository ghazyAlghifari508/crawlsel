import { Link } from "@tanstack/react-router";
import { estimateExtractionCredits } from "~/features/billing/catalog";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { AnySettings } from "~/features/scrape/types/parameter-spec";
import type { ScrapeMode } from "~/features/scrape/types/status";

export function WorkspaceEntitlementBar({ billing }: { billing: WorkspaceBillingSnapshot }) {
  return (
    <aside className="workspace-entitlement" aria-label="Plan and credit balance">
      <div className="workspace-entitlement__items">
        <span className="status-pill status-pill--positive">{billing.planName}</span>
        <span>
          <strong>{billing.availableCredits.toLocaleString("en-US")}</strong> /{" "}
          {billing.allocatedCredits.toLocaleString("en-US")} credits available
        </span>
        {billing.reservedCredits > 0 ? (
          <span>({billing.reservedCredits.toLocaleString("en-US")} reserved)</span>
        ) : null}
        <span>
          Active jobs: {billing.activeJobsCount} / {billing.concurrentJobsLimit}
        </span>
        <span>Crawl cap: {billing.maxPagesPerCrawl} pages</span>
      </div>
      <Link to="/pricing" className="inline-link">
        {billing.plan === "free" ? "Upgrade plan" : "Manage plan"}
      </Link>
    </aside>
  );
}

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
          ? `Reserves ${estimate.reservedCredits} credits (${maxPages} max pages × 1 credit; unused credits returned on completion)`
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
