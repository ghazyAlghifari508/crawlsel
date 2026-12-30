import type { PlanCatalogEntry } from "~/features/billing/catalog";
import { ANNUAL_PRICING_PREVIEW, type BillingInterval } from "~/features/billing/pricing-preview";
import type { PricingPageData } from "~/features/billing/types";

export type PricingPlanActionKind = "sign-in" | "checkout" | "unavailable";

export interface PricingPlanAction {
  readonly label: string;
  readonly kind: PricingPlanActionKind;
  readonly disabled: boolean;
}

/**
 * Resolves the visible CTA for one plan. Account-state labels are preserved
 * from the monthly flow; the annual preview deliberately has no checkout path
 * until the billing backend supports annual subscriptions.
 */
export function resolvePricingPlanAction(
  plan: PlanCatalogEntry,
  data: Pick<PricingPageData, "billing" | "payments">,
  interval: BillingInterval,
): PricingPlanAction {
  const yearlyPreviewSelected =
    interval === "yearly" && ANNUAL_PRICING_PREVIEW.enabled && plan.id !== "free";

  if (yearlyPreviewSelected) {
    return {
      label:
        data.billing?.currentPlan === plan.id
          ? "Current monthly plan · Yearly coming soon"
          : "Yearly coming soon",
      kind: "unavailable",
      disabled: true,
    };
  }

  if (!data.billing) {
    if (plan.id === "free") {
      return { label: "Start free", kind: "sign-in", disabled: false };
    }
    return {
      label: `Sign in to choose ${plan.name}`,
      kind: "sign-in",
      disabled: false,
    };
  }

  if (plan.id === "free") {
    const isCurrent = data.billing.currentPlan === "free";
    return {
      label: isCurrent ? "Current plan" : "Included with every account",
      kind: "unavailable",
      disabled: true,
    };
  }

  if (!data.payments.configured) {
    return {
      label: data.billing.currentPlan === plan.id ? "Current plan" : "Checkout unavailable",
      kind: "unavailable",
      disabled: true,
    };
  }

  const eligibility = data.billing.eligibility[plan.id];
  if (!eligibility.allowed) {
    const label =
      eligibility.reasonCode === "already_scheduled"
        ? "Scheduled next period"
        : eligibility.reasonCode === "pending_checkout_exists"
          ? "Pending payment exists"
          : "Plan change locked";
    return {
      label: data.billing.currentPlan === plan.id ? `Current plan · ${label}` : label,
      kind: "unavailable",
      disabled: true,
    };
  }

  if (eligibility.purchaseKind === "upgrade") {
    return { label: `Upgrade to ${plan.name} now`, kind: "checkout", disabled: false };
  }
  if (eligibility.purchaseKind === "renewal") {
    return { label: `Renew ${plan.name} for next month`, kind: "checkout", disabled: false };
  }
  if (eligibility.purchaseKind === "scheduled_downgrade") {
    return { label: `Schedule ${plan.name} next period`, kind: "checkout", disabled: false };
  }
  return { label: `Choose ${plan.name}`, kind: "checkout", disabled: false };
}
