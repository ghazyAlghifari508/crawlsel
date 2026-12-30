import { effectiveCreditAllocation } from "~/features/billing/credit-balance";
import type { BillingPeriodSummary } from "~/features/billing/types";
import {
  formatShortUtcDate,
  formatSignedInteger,
  formatUtcDateRange,
  formatUtcTime,
} from "./admin-format";

export function AdminEntitlementPanel({
  activePeriod,
  scheduledPeriod,
}: {
  activePeriod: BillingPeriodSummary;
  scheduledPeriod: BillingPeriodSummary | null;
}) {
  const effectiveTotal = effectiveCreditAllocation(activePeriod);
  const usedPct =
    effectiveTotal > 0 ? Math.min(100, (activePeriod.consumedCredits / effectiveTotal) * 100) : 0;
  const reservedPct =
    effectiveTotal > 0
      ? Math.min(100 - usedPct, (activePeriod.reservedCredits / effectiveTotal) * 100)
      : 0;

  return (
    <section className="admin-panel" aria-labelledby="admin-entitlement-summary">
      <div className="admin-panel__head">
        <h2 id="admin-entitlement-summary" className="admin-panel__title">
          Entitlement &amp; credit balance
        </h2>
        <span className="admin-plan-text">{activePeriod.planName}</span>
      </div>

      <dl className="admin-summary-metrics">
        <div className="admin-summary-metric">
          <dt>Available</dt>
          <dd className="admin-tabular">{activePeriod.availableCredits.toLocaleString("en-US")}</dd>
        </div>
        <div className="admin-summary-metric">
          <dt>Used</dt>
          <dd className="admin-tabular">{activePeriod.consumedCredits.toLocaleString("en-US")}</dd>
        </div>
        <div className="admin-summary-metric">
          <dt>Reserved</dt>
          <dd className="admin-tabular">{activePeriod.reservedCredits.toLocaleString("en-US")}</dd>
        </div>
        <div className="admin-summary-metric">
          <dt>Total allocation</dt>
          <dd className="admin-tabular">{effectiveTotal.toLocaleString("en-US")}</dd>
        </div>
      </dl>

      {effectiveTotal > 0 ? (
        <div className="admin-usage-meter-wrap">
          <div
            className="admin-usage-meter"
            role="img"
            aria-label={`${activePeriod.consumedCredits} used, ${activePeriod.reservedCredits} reserved, ${activePeriod.availableCredits} available out of ${effectiveTotal} credits`}
          >
            <span className="admin-usage-meter__used" style={{ width: `${usedPct}%` }} />
            <span className="admin-usage-meter__reserved" style={{ width: `${reservedPct}%` }} />
          </div>
          <div className="admin-usage-legend">
            <span>
              <span className="admin-legend-swatch admin-legend-swatch--used" aria-hidden="true" />
              Used
            </span>
            <span>
              <span
                className="admin-legend-swatch admin-legend-swatch--reserved"
                aria-hidden="true"
              />
              Reserved
            </span>
            <span>
              Period: {formatUtcDateRange(activePeriod.periodStart, activePeriod.periodEnd)}
            </span>
          </div>
        </div>
      ) : (
        <p className="admin-panel__note">
          Period: {formatUtcDateRange(activePeriod.periodStart, activePeriod.periodEnd)}
        </p>
      )}

      {activePeriod.adjustedCredits !== 0 ? (
        <p className="admin-panel__note">
          Base allocation {activePeriod.allocatedCredits.toLocaleString("en-US")} · Manual
          adjustments {formatSignedInteger(activePeriod.adjustedCredits)}
        </p>
      ) : null}

      {scheduledPeriod ? (
        <p className="admin-panel__note">
          Scheduled next period: {scheduledPeriod.planName} starting{" "}
          {formatShortUtcDate(scheduledPeriod.periodStart)}{" "}
          {formatUtcTime(scheduledPeriod.periodStart)}
        </p>
      ) : null}
    </section>
  );
}
