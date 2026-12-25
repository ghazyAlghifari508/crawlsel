import {
  CheckIcon,
  CircleNotchIcon,
  CoinsIcon,
  GlobeIcon,
  LightningIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { buildSignInSearch } from "~/features/auth/guards";
import { formatIdr, type PaidPlanId, type PlanCatalogEntry } from "~/features/billing/catalog";
import { resolvePricingPlanAction } from "~/features/billing/pricing-plan-action";
import {
  ANNUAL_PRICING_PREVIEW,
  type BillingInterval,
  getAnnualPricePreview,
} from "~/features/billing/pricing-preview";
import type { PricingPageData } from "~/features/billing/types";
import type { ScrapeMode } from "~/features/scrape/types/status";

const MODE_FEATURES = {
  html: "Rendered HTML extraction",
  design: "DESIGN.md generation",
  images: "Website image extraction",
  crawl: "Website crawling",
} as const satisfies Record<ScrapeMode, string>;

const MODE_FEATURE_ORDER = [
  "html",
  "design",
  "images",
  "crawl",
] as const satisfies readonly ScrapeMode[];

function planFeatures(plan: PlanCatalogEntry): string[] {
  const features: string[] = [];
  for (const mode of MODE_FEATURE_ORDER) {
    if (plan.entitlements.supportedModes.includes(mode)) {
      features.push(MODE_FEATURES[mode]);
    }
  }

  if (plan.entitlements.visualSitemap && plan.entitlements.websiteBlueprint) {
    features.push("Visual sitemap and website blueprint");
  } else {
    if (plan.entitlements.visualSitemap) features.push("Visual sitemap");
    if (plan.entitlements.websiteBlueprint) features.push("Website blueprint");
  }

  if (plan.entitlements.copyAndDownload) {
    features.push("Copy and download results");
  }
  return features;
}

export interface PricingPlanCardProps {
  plan: PlanCatalogEntry;
  interval: BillingInterval;
  data: Pick<PricingPageData, "billing" | "payments">;
  isCurrent: boolean;
  busyPlan: PaidPlanId | "sync" | null;
  onCheckout: (plan: PaidPlanId) => void;
}

export function PricingPlanCard({
  plan,
  interval,
  data,
  isCurrent,
  busyPlan,
  onCheckout,
}: PricingPlanCardProps) {
  const annualPreviewActive =
    interval === "yearly" && ANNUAL_PRICING_PREVIEW.enabled && plan.paymentRequired;
  const annualPreview = annualPreviewActive ? getAnnualPricePreview(plan.monthlyPriceIdr) : null;
  const primaryPriceIdr = annualPreview ? annualPreview.monthlyEquivalentIdr : plan.monthlyPriceIdr;
  const priceState = annualPreview ? "yearly" : "monthly";
  const priceKey = `${plan.id}-${priceState}`;
  const billingText = annualPreview
    ? `${formatIdr(annualPreview.annualTotalIdr)} billed yearly`
    : plan.paymentRequired
      ? "Billed monthly"
      : "Free forever";
  const action = resolvePricingPlanAction(plan, data, interval);
  const paidPlanId: PaidPlanId | null = plan.id === "free" ? null : plan.id;
  const featured = plan.id === "pro";
  const busy = busyPlan === plan.id;
  const ctaClass = `${featured ? "button-primary" : "button-secondary"} pricing-plan__cta`;
  const features = planFeatures(plan);

  return (
    <li
      className={`pricing-plan${featured ? " pricing-plan--featured" : ""}`}
      aria-labelledby={`pricing-plan-${plan.id}`}
      data-paid={plan.paymentRequired ? "true" : "false"}
    >
      <div className="pricing-plan__head">
        <div>
          <h2 id={`pricing-plan-${plan.id}`} className="pricing-plan__name">
            {plan.name}
          </h2>
          <p className="pricing-plan__description">{plan.tagline}</p>
        </div>
        {isCurrent ? <span className="pricing-plan__current">Current plan</span> : null}
      </div>

      <div className="pricing-plan__price">
        <div className="pricing-plan__price-line">
          <span key={priceKey} className="pricing-plan__amount">
            {formatIdr(primaryPriceIdr)}
          </span>
          <span className="pricing-plan__unit">/ month</span>
        </div>
        <div
          key={`${priceKey}-was`}
          className="pricing-plan__was"
          aria-hidden={annualPreview ? undefined : true}
        >
          {annualPreview ? (
            <>
              <span className="visually-hidden">Regular monthly price </span>
              <span className="pricing-plan__was-price">{formatIdr(plan.monthlyPriceIdr)}</span>
              <span className="pricing-plan__was-unit">/ month</span>
            </>
          ) : null}
        </div>
        <p key={`${priceKey}-billing`} className="pricing-plan__billing">
          <span>{billingText}</span>
          {annualPreview ? (
            <span className="pricing-plan__savings">
              Save {formatIdr(annualPreview.annualSavingsIdr)} per year
            </span>
          ) : null}
        </p>
      </div>

      <div className="pricing-plan__action">
        {action.kind === "sign-in" ? (
          <Link to="/sign-in" search={buildSignInSearch("/pricing")} className={ctaClass}>
            {action.label}
          </Link>
        ) : action.kind === "checkout" && paidPlanId ? (
          <button
            type="button"
            className={ctaClass}
            disabled={action.disabled || busyPlan !== null}
            aria-busy={busy ? true : undefined}
            onClick={() => onCheckout(paidPlanId)}
          >
            {busy ? (
              <CircleNotchIcon size={16} weight="bold" className="spin" aria-hidden="true" />
            ) : null}
            <span>{busy ? "Opening checkout…" : action.label}</span>
          </button>
        ) : (
          <button type="button" className={ctaClass} disabled>
            {action.label}
          </button>
        )}
      </div>

      <hr className="pricing-plan__divider" />

      <dl className="pricing-plan__metrics">
        <div className="pricing-plan__metric">
          <dt>
            <CoinsIcon size={16} weight="regular" aria-hidden="true" />
            <span>Monthly credits</span>
          </dt>
          <dd>{plan.monthlyCredits.toLocaleString("en-US")}</dd>
        </div>
        <div className="pricing-plan__metric">
          <dt>
            <LightningIcon size={16} weight="regular" aria-hidden="true" />
            <span>Concurrent jobs</span>
          </dt>
          <dd>{plan.entitlements.concurrentJobs}</dd>
        </div>
        <div className="pricing-plan__metric">
          <dt>
            <GlobeIcon size={16} weight="regular" aria-hidden="true" />
            <span>Pages per crawl</span>
          </dt>
          <dd>{plan.entitlements.maxPagesPerCrawl}</dd>
        </div>
      </dl>

      <hr className="pricing-plan__divider" />

      <div className="pricing-plan__features">
        <p className="pricing-plan__features-title">Included features</p>
        <ul aria-label="Included features">
          {features.map((feature) => (
            <li key={feature}>
              <CheckIcon size={15} weight="bold" aria-hidden="true" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
