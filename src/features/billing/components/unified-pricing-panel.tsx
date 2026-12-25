import type { PaidPlanId, PlanCatalogEntry } from "~/features/billing/catalog";
import type { BillingInterval } from "~/features/billing/pricing-preview";
import type { PricingPageData } from "~/features/billing/types";
import { PricingPlanColumn } from "./pricing-plan-column";

export interface UnifiedPricingPanelProps {
  plans: readonly PlanCatalogEntry[];
  interval: BillingInterval;
  data: Pick<PricingPageData, "billing" | "payments">;
  busyPlan: PaidPlanId | "sync" | null;
  priceMotion: boolean;
  onCheckout: (plan: PaidPlanId) => void;
}

/**
 * UI-16: Free, Pro, and Max share one opaque continuous surface. The columns
 * have no gaps or individual card chrome; CSS supplies the vertical separators
 * on desktop and horizontal separators when stacked on smaller viewports.
 */
export function UnifiedPricingPanel({
  plans,
  interval,
  data,
  busyPlan,
  priceMotion,
  onCheckout,
}: UnifiedPricingPanelProps) {
  return (
    <ul
      className="pricing-panel"
      id="pricing-plans"
      aria-label="Crawlsel subscription tiers"
      data-price-motion={priceMotion ? "true" : "false"}
    >
      {plans.map((plan) => (
        <PricingPlanColumn
          key={plan.id}
          plan={plan}
          interval={interval}
          data={data}
          isCurrent={data.billing?.currentPlan === plan.id}
          busyPlan={busyPlan}
          onCheckout={onCheckout}
        />
      ))}
    </ul>
  );
}
