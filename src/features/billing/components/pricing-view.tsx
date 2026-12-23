import { ArrowRightIcon, CheckIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { Link, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { PageContainer } from "~/components/ui/page-container";
import { buildSignInSearch } from "~/features/auth/guards";
import { formatIdr, type PaidPlanId, type PlanCatalogEntry } from "~/features/billing/catalog";
import type { PaymentOrderSummary, PricingPageData } from "~/features/billing/types";
import {
  launchSnapCheckout,
  PaymentClientError,
  requestPlanCheckout,
  syncPaymentOrder,
} from "~/features/payments/client";
import { Notice } from "~/features/scrape/components/shared/notice";

export interface PricingViewProps {
  data: PricingPageData;
}

function formatUtcDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function planFeatureList(plan: PlanCatalogEntry): string[] {
  return [
    `${plan.entitlements.supportedModes.length} extraction workflows (Crawl, DESIGN.md, HTML, Images)`,
    `${plan.entitlements.concurrentJobs} concurrent ${plan.entitlements.concurrentJobs === 1 ? "job" : "jobs"} in workspace`,
    `Up to ${plan.entitlements.maxPagesPerCrawl} pages per crawl`,
    "Visual sitemap, blueprint, copy & ZIP export",
  ];
}

function ctaLabel(
  entry: PlanCatalogEntry,
  data: PricingPageData,
): { label: string; disabled: boolean; note: string } {
  const { billing, payments } = data;
  if (!billing) {
    if (entry.id === "free") {
      return {
        label: "Sign in to start Free",
        disabled: false,
        note: "Provisioned automatically on sign-in.",
      };
    }
    return {
      label: `Sign in to choose ${entry.name}`,
      disabled: false,
      note: `${formatIdr(entry.monthlyPriceIdr)}/month paid monthly via Midtrans.`,
    };
  }

  if (entry.id === "free") {
    const isCurrent = billing.currentPlan === "free";
    return {
      label: isCurrent ? "Current plan" : "Default fallback tier",
      disabled: true,
      note: isCurrent
        ? `Renews ${formatUtcDate(billing.activePeriod.periodEnd)} UTC.`
        : "Applies automatically when paid periods expire without renewal.",
    };
  }

  const eligibility = billing.eligibility[entry.id];
  if (!payments.configured) {
    return {
      label: "Checkout unavailable",
      disabled: true,
      note: "Midtrans credentials are not configured in this environment.",
    };
  }
  if (!eligibility.allowed) {
    return {
      label:
        eligibility.reasonCode === "already_scheduled"
          ? "Scheduled next period"
          : eligibility.reasonCode === "pending_checkout_exists"
            ? "Pending payment exists"
            : "Plan change locked",
      disabled: true,
      note: eligibility.message,
    };
  }

  if (eligibility.purchaseKind === "upgrade") {
    return { label: `Upgrade to ${entry.name} now`, disabled: false, note: eligibility.message };
  }
  if (eligibility.purchaseKind === "renewal") {
    return {
      label: `Renew ${entry.name} for next month`,
      disabled: false,
      note: eligibility.message,
    };
  }
  if (eligibility.purchaseKind === "scheduled_downgrade") {
    return {
      label: `Schedule ${entry.name} next period`,
      disabled: false,
      note: eligibility.message,
    };
  }
  return { label: `Choose ${entry.name}`, disabled: false, note: eligibility.message };
}

export function PricingView({ data }: PricingViewProps) {
  const router = useRouter();
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | "sync" | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);
  const [activeOrder, setActiveOrder] = useState<PaymentOrderSummary | null>(null);
  const idemKeys = useRef<Partial<Record<PaidPlanId, string>>>({});

  async function refreshAfterOrder(orderId: string) {
    setBusyPlan("sync");
    try {
      const synced = await syncPaymentOrder(orderId);
      setActiveOrder(synced.order);
      if (synced.order.status === "paid") {
        setStatusMessage({
          tone: "info",
          text: `Payment verified (${synced.order.orderId}). ${synced.billing.planCatalog.name} is active (${synced.billing.activePeriod.availableCredits.toLocaleString("en-US")} credits available).`,
        });
        idemKeys.current = {};
      } else {
        setStatusMessage({
          tone: "info",
          text: `Order ${synced.order.orderId} is currently ${synced.order.status}. Finish payment or refresh again once settled.`,
        });
      }
      await router.invalidate();
    } catch (error) {
      setStatusMessage({
        tone: "error",
        text: error instanceof PaymentClientError ? error.message : "Could not check order status.",
      });
    } finally {
      setBusyPlan(null);
    }
  }

  async function handlePlanCheckout(targetPlan: PaidPlanId) {
    if (busyPlan) return;
    setBusyPlan(targetPlan);
    setStatusMessage(null);

    if (!idemKeys.current[targetPlan]) {
      idemKeys.current[targetPlan] = crypto.randomUUID();
    }
    const key = idemKeys.current[targetPlan] ?? crypto.randomUUID();

    try {
      const res = await requestPlanCheckout(targetPlan, key);
      setActiveOrder(res.order);
      if (res.order.status === "paid") {
        await refreshAfterOrder(res.order.orderId);
        return;
      }
      launchSnapCheckout({
        order: res.order,
        snapJsUrl: data.payments.snapJsUrl,
        clientKey: data.payments.clientKey,
        onSettled: (orderId) => void refreshAfterOrder(orderId),
        onFallbackRedirect: (url) => {
          window.location.assign(url);
        },
        onUnavailable: (message) => {
          setStatusMessage({ tone: "error", text: message });
          setBusyPlan(null);
        },
      });
    } catch (error) {
      setStatusMessage({
        tone: "error",
        text: error instanceof PaymentClientError ? error.message : "Checkout could not start.",
      });
      setBusyPlan(null);
    }
  }

  const pendingOrderId =
    activeOrder?.status === "pending"
      ? activeOrder.orderId
      : (data.billing?.pendingCheckoutOrderId ?? null);

  return (
    <section className="billing-page">
      <PageContainer>
        <header className="billing-hero">
          <p className="eyebrow">Pricing &amp; Plans</p>
          <h1 className="type-heading-lg">
            Simple <em className="type-emphasis">monthly</em> plans for structured web extraction.
          </h1>
          <p className="type-body billing-hero__lead">
            Every account includes 50 monthly Free credits. Paid plans grant a fixed monthly credit
            allocation and higher concurrency with transparent IDR checkout.
          </p>
        </header>

        {data.billing ? (
          <section className="billing-summary-bar" aria-label="Current subscription status">
            <div className="billing-summary-bar__meta">
              <span className="status-pill status-pill--positive">
                {data.billing.planCatalog.name} active
              </span>
              <span>
                {data.billing.activePeriod.availableCredits.toLocaleString("en-US")} available /{" "}
                {data.billing.activePeriod.allocatedCredits.toLocaleString("en-US")} credits
              </span>
              <span>Ends {formatUtcDate(data.billing.activePeriod.periodEnd)} UTC</span>
              {data.billing.scheduledPeriod ? (
                <span>
                  Next: {data.billing.scheduledPeriod.planName} starts{" "}
                  {formatUtcDate(data.billing.scheduledPeriod.periodStart)} UTC
                </span>
              ) : null}
            </div>
            <Link to="/account" className="button-ghost">
              Billing details
            </Link>
          </section>
        ) : null}

        {pendingOrderId ? (
          <div className="billing-banner">
            <Notice title="Pending checkout waiting for settlement">
              Order <code>{pendingOrderId}</code> is currently pending payment confirmation.{" "}
              {activeOrder?.redirectUrl ? (
                <a href={activeOrder.redirectUrl} className="inline-link">
                  Open payment page
                </a>
              ) : (
                <Link to="/account" className="inline-link">
                  Open payment details in Account
                </Link>
              )}
            </Notice>
            <button
              type="button"
              className="button-secondary"
              disabled={busyPlan !== null}
              onClick={() => void refreshAfterOrder(pendingOrderId)}
            >
              {busyPlan === "sync" ? (
                <CircleNotchIcon size={16} weight="bold" className="spin" aria-hidden="true" />
              ) : null}
              <span>Check payment status</span>
            </button>
          </div>
        ) : null}

        {statusMessage ? (
          <div className="billing-feedback">
            <Notice tone={statusMessage.tone}>{statusMessage.text}</Notice>
          </div>
        ) : null}

        <ul className="pricing-grid" aria-label="Crawlsel subscription tiers">
          {data.catalog.plans.map((plan) => {
            const isCurrent = data.billing?.currentPlan === plan.id;
            const action = ctaLabel(plan, data);
            const isFeatured = plan.id === "pro";

            return (
              <li
                key={plan.id}
                className={`pricing-card${isFeatured ? " pricing-card--featured" : ""}`}
              >
                <div className="pricing-card__head">
                  <div>
                    <h2 className="pricing-card__title">{plan.name}</h2>
                    <p className="pricing-card__summary">{plan.tagline}</p>
                  </div>
                  {isCurrent ? (
                    <span className="status-pill status-pill--positive">Active</span>
                  ) : null}
                </div>

                <div className="pricing-card__price">
                  <span className="pricing-card__amount">{formatIdr(plan.monthlyPriceIdr)}</span>
                  <span className="pricing-card__interval">/ month</span>
                </div>

                <dl className="pricing-specs">
                  <div className="pricing-specs__row">
                    <dt>Monthly credits</dt>
                    <dd>{plan.monthlyCredits.toLocaleString("en-US")}</dd>
                  </div>
                  <div className="pricing-specs__row">
                    <dt>Concurrent extractions</dt>
                    <dd>{plan.entitlements.concurrentJobs}</dd>
                  </div>
                  <div className="pricing-specs__row">
                    <dt>Max pages per crawl</dt>
                    <dd>{plan.entitlements.maxPagesPerCrawl}</dd>
                  </div>
                </dl>

                <ul className="pricing-features">
                  {planFeatureList(plan).map((item) => (
                    <li key={item}>
                      <CheckIcon size={15} weight="bold" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="pricing-card__footer">
                  {!data.billing ? (
                    <Link
                      to="/sign-in"
                      search={buildSignInSearch("/pricing")}
                      className={
                        isFeatured
                          ? "button-primary pricing-card__cta"
                          : "button-secondary pricing-card__cta"
                      }
                    >
                      <span>{action.label}</span>
                      <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
                    </Link>
                  ) : plan.id === "free" ? (
                    <button type="button" disabled className="button-secondary pricing-card__cta">
                      {action.label}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={action.disabled || busyPlan !== null}
                      className={
                        isFeatured
                          ? "button-primary pricing-card__cta"
                          : "button-secondary pricing-card__cta"
                      }
                      onClick={() => void handlePlanCheckout(plan.id as PaidPlanId)}
                    >
                      {busyPlan === plan.id ? (
                        <CircleNotchIcon
                          size={16}
                          weight="bold"
                          className="spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
                      )}
                      <span>{busyPlan === plan.id ? "Opening checkout…" : action.label}</span>
                    </button>
                  )}
                  <p className="pricing-card__note">{action.note}</p>
                </div>
              </li>
            );
          })}
        </ul>

        <section className="billing-section" aria-labelledby="credit-rules-heading">
          <h2 id="credit-rules-heading" className="type-heading-sm">
            Extraction credit costs &amp; monthly policy
          </h2>
          <div className="billing-rules-grid">
            <div className="billing-card">
              <h3 className="billing-card__title">Credits per workflow</h3>
              <dl className="account-details">
                <div className="account-details__row">
                  <dt className="account-details__label">Scrape HTML</dt>
                  <dd className="account-details__value">2 credits / extraction</dd>
                </div>
                <div className="account-details__row">
                  <dt className="account-details__label">Scrape Images</dt>
                  <dd className="account-details__value">3 credits / extraction</dd>
                </div>
                <div className="account-details__row">
                  <dt className="account-details__label">Generate DESIGN.md</dt>
                  <dd className="account-details__value">
                    5 credits / extraction (includes AI synthesis when available)
                  </dd>
                </div>
                <div className="account-details__row">
                  <dt className="account-details__label">Crawl Website</dt>
                  <dd className="account-details__value">
                    1 credit / unique completed page (reserves max pages upfront, refunds unused)
                  </dd>
                </div>
              </dl>
            </div>

            <div className="billing-card">
              <h3 className="billing-card__title">Billing terms</h3>
              <ul className="billing-policy-list">
                <li>No auto-recurring charges: you initiate renewals manually each month.</li>
                <li>Unused monthly credits expire cleanly at period end (no credit rollover).</li>
                <li>
                  Upgrading from Pro to Max activates immediately at Rp129,000 with 3,000 new
                  credits.
                </li>
                <li>
                  Downgrading or renewing while active schedules your next period seamlessly at
                  current period end.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </PageContainer>
    </section>
  );
}
