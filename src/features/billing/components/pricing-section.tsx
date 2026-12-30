import { CircleNotchIcon } from "@phosphor-icons/react";
import { Link, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { PageContainer } from "~/components/ui/page-container";
import type { PaidPlanId } from "~/features/billing/catalog";
import { ANNUAL_PRICING_PREVIEW, type BillingInterval } from "~/features/billing/pricing-preview";
import type { PaymentOrderSummary, PricingPageData } from "~/features/billing/types";
import {
  launchSnapCheckout,
  PaymentClientError,
  requestPlanCheckout,
  syncPaymentOrder,
} from "~/features/payments/client";
import { Notice } from "~/features/scrape/components/shared/notice";
import { BillingIntervalSelector } from "./billing-interval-selector";
import { PricingOuterCard } from "./pricing-outer-card";
import { UnifiedPricingPanel } from "./unified-pricing-panel";

export interface PricingSectionProps {
  data: PricingPageData;
}

export function PricingSection({ data }: PricingSectionProps) {
  const router = useRouter();
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("monthly");
  const [hasChangedInterval, setHasChangedInterval] = useState(false);
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | "sync" | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);
  const [activeOrder, setActiveOrder] = useState<PaymentOrderSummary | null>(null);
  const idemKeys = useRef<Partial<Record<PaidPlanId, string>>>({});

  const effectiveInterval = ANNUAL_PRICING_PREVIEW.enabled ? billingInterval : "monthly";

  function handleIntervalChange(nextInterval: BillingInterval) {
    setHasChangedInterval(true);
    setBillingInterval(nextInterval);
  }

  async function refreshAfterOrder(orderId: string) {
    setBusyPlan("sync");
    try {
      const synced = await syncPaymentOrder(orderId);
      setActiveOrder(synced.order);
      if (synced.order.status === "paid") {
        setStatusMessage({
          tone: "info",
          text: `Payment verified (${synced.order.orderId}). ${synced.billing.planCatalog.name} is active (${synced.billing.activePeriod.availableCredits.toLocaleString("en-US")} credits available). Renewals are manual and unused credits expire at the end of the period.`,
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
    if (busyPlan || effectiveInterval !== "monthly") return;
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
  const checkoutUnavailable = Boolean(data.billing && !data.payments.configured);
  const hasNotices = Boolean(pendingOrderId || statusMessage || checkoutUnavailable);

  return (
    <section className="pricing-page">
      <PageContainer width="wide">
        <header className="pricing-hero">
          <h1 className="pricing-hero__title">Start free. Scale as you need.</h1>
          <p className="pricing-hero__lead">
            All extraction modes, on every plan. Choose the capacity that fits your projects.
          </p>
          {ANNUAL_PRICING_PREVIEW.enabled ? (
            <BillingIntervalSelector value={billingInterval} onChange={handleIntervalChange} />
          ) : null}
          {effectiveInterval === "yearly" ? (
            <p className="pricing-hero__lead">
              Yearly pricing preview. Checkout is available monthly; annual credit allocation is not
              yet supported.
            </p>
          ) : null}
        </header>

        {hasNotices ? (
          <div className="pricing-notices">
            {pendingOrderId ? (
              <div className="billing-banner">
                <Notice title="Pending checkout waiting for settlement">
                  Order <code>{pendingOrderId}</code> is currently pending payment confirmation.{" "}
                  {activeOrder?.redirectUrl ? (
                    <a href={activeOrder.redirectUrl} className="inline-link">
                      Open payment page
                    </a>
                  ) : (
                    <Link to="/billing" search={{ order: pendingOrderId }} className="inline-link">
                      Open payment details in Billing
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

            {statusMessage ? <Notice tone={statusMessage.tone}>{statusMessage.text}</Notice> : null}

            {checkoutUnavailable ? (
              <Notice title="Checkout unavailable">
                Midtrans is not configured in this environment, so paid plan changes cannot be
                started.
              </Notice>
            ) : null}
          </div>
        ) : null}

        <PricingOuterCard>
          <UnifiedPricingPanel
            plans={data.catalog.plans}
            interval={effectiveInterval}
            data={data}
            busyPlan={busyPlan}
            priceMotion={hasChangedInterval}
            onCheckout={(planId) => void handlePlanCheckout(planId)}
          />
        </PricingOuterCard>
      </PageContainer>
    </section>
  );
}
