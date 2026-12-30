import { describe, expect, it } from "vitest";
import { getPlanDefinition } from "~/features/billing/catalog";
import { resolvePricingPlanAction } from "~/features/billing/pricing-plan-action";
import { resolvePlanEligibility } from "~/features/billing/services/subscriptions";
import type { BillingPeriodSummary, CreditActivityItem } from "~/features/billing/types";
import { checkoutRequestSchema } from "~/features/payments/types";
import {
  describeCreditActivityItem,
  describeSubscriptionMetadata,
  isSingleCalendarMonthPeriod,
} from "./billing-display";

function basePeriod(overrides: Partial<BillingPeriodSummary> = {}): BillingPeriodSummary {
  return {
    id: "period-1",
    plan: "pro",
    planName: "Pro",
    status: "active",
    periodStart: "2026-04-01T00:00:00.000Z",
    periodEnd: "2026-05-01T00:00:00.000Z",
    allocatedCredits: 1000,
    adjustedCredits: 0,
    consumedCredits: 0,
    reservedCredits: 0,
    availableCredits: 1000,
    concurrentJobsLimit: 2,
    maxPagesPerCrawl: 30,
    priceIdrSnapshot: 49000,
    allocationGrantedAt: "2026-04-01T00:00:00.000Z",
    isPaymentBacked: true,
    ...overrides,
  };
}

function baseActivity(overrides: Partial<CreditActivityItem> = {}): CreditActivityItem {
  return {
    id: "op:crawl-1",
    correlated: true,
    kind: "extraction",
    state: "partially_returned",
    occurredAt: "2026-12-29T10:05:00.000Z",
    billingPeriodId: "period-max",
    billingPeriodPlan: "max",
    billingPeriodPaymentBacked: false,
    scrapeMode: "crawl",
    scrapeDomain: "insforge.dev",
    scrapeReference: "scrape-1",
    creditOperationId: "crawl-1",
    operationStatus: "settled",
    reservedCredits: 50,
    consumedCredits: 32,
    returnedCredits: 18,
    openReservedCredits: 0,
    netAvailableDelta: -32,
    finalCreditCost: 32,
    returnedToClosedPeriod: false,
    primaryReason: "Completed crawl",
    paymentOrderId: null,
    entries: [],
    ...overrides,
  };
}

describe("Billing subscription metadata and activity presentation", () => {
  it("reports monthly interval only for payment-backed single-month periods", () => {
    expect(
      isSingleCalendarMonthPeriod("2026-04-01T00:00:00.000Z", "2026-05-01T00:00:00.000Z"),
    ).toBe(true);
    expect(
      isSingleCalendarMonthPeriod("2024-02-29T10:00:00.000Z", "2024-03-31T10:00:00.000Z"),
    ).toBe(true);
    expect(
      isSingleCalendarMonthPeriod("2026-12-28T00:00:00.000Z", "2027-12-28T00:00:00.000Z"),
    ).toBe(false);

    expect(
      describeSubscriptionMetadata(basePeriod({ plan: "free", isPaymentBacked: false })).facts,
    ).toEqual([{ label: "Renewal", value: "No charge" }]);
    expect(describeSubscriptionMetadata(basePeriod()).facts).toEqual([
      { label: "Billing", value: "Monthly" },
      { label: "Renewal", value: "Manual" },
    ]);
    expect(
      describeSubscriptionMetadata(
        basePeriod({
          plan: "max",
          planName: "Max",
          periodStart: "2026-12-28T00:00:00.000Z",
          periodEnd: "2027-12-28T00:00:00.000Z",
          allocatedCredits: 36000,
          isPaymentBacked: false,
        }),
      ).facts,
    ).toEqual([{ label: "Renewal", value: "Manual" }]);
  });

  it("formats completed, pending, returned, manual allocation, adjustment, and legacy activities honestly", () => {
    expect(describeCreditActivityItem(baseActivity())).toMatchObject({
      title: "Website crawl",
      secondary: "insforge.dev",
      credits: "\u221232",
      isPending: false,
    });
    expect(
      describeCreditActivityItem(
        baseActivity({
          state: "pending",
          operationStatus: "reserved",
          reservedCredits: 50,
          openReservedCredits: 50,
          consumedCredits: 0,
          returnedCredits: 0,
          finalCreditCost: null,
        }),
      ),
    ).toMatchObject({ credits: "50 reserved", isPending: true });
    expect(
      describeCreditActivityItem(
        baseActivity({
          state: "returned",
          operationStatus: "released",
          reservedCredits: 5,
          consumedCredits: 0,
          returnedCredits: 5,
          finalCreditCost: 0,
          returnedToClosedPeriod: true,
        }),
      ),
    ).toMatchObject({ credits: "0", creditsNote: "Returned (closed period)" });
    expect(
      describeCreditActivityItem(
        baseActivity({
          id: "entry:alloc-1",
          correlated: false,
          kind: "allocation",
          state: "allocated",
          billingPeriodPlan: "max",
          billingPeriodPaymentBacked: false,
          scrapeMode: null,
          scrapeDomain: null,
          netAvailableDelta: 36000,
          finalCreditCost: null,
        }),
      ),
    ).toMatchObject({ title: "Manual credit allocation", credits: "+36,000" });
    expect(
      describeCreditActivityItem(
        baseActivity({
          id: "entry:adj-1",
          correlated: false,
          kind: "adjustment",
          state: "adjusted",
          scrapeMode: null,
          scrapeDomain: null,
          primaryReason: "Correction",
          netAvailableDelta: -100,
          finalCreditCost: null,
        }),
      ),
    ).toMatchObject({ title: "Credit adjustment", secondary: "Correction", credits: "\u2212100" });
    expect(
      describeCreditActivityItem(
        baseActivity({
          id: "entry:leg-1",
          correlated: false,
          state: "legacy_consumed",
          scrapeMode: null,
          scrapeDomain: null,
          consumedCredits: 6,
          finalCreditCost: 6,
        }),
      ),
    ).toMatchObject({
      title: "Credit consumption",
      secondary: "Legacy record",
      credits: "\u22126",
      creditsNote: "Legacy entry",
    });
    expect(
      describeCreditActivityItem(
        baseActivity({
          id: "entry:leg-2",
          correlated: false,
          state: "legacy_released",
          scrapeMode: null,
          scrapeDomain: null,
          returnedCredits: 4,
          finalCreditCost: null,
        }),
      ),
    ).toMatchObject({
      title: "Credits returned",
      secondary: "Legacy record",
      credits: "+4",
      creditsNote: "Returned",
    });
  });

  it("keeps pricing actions aligned with monthly entitlements and rejects yearly/client-price checkout requests", () => {
    const pricingData = {
      billing: {
        currentPlan: "pro" as const,
        planCatalog: getPlanDefinition("pro"),
        activePeriod: basePeriod(),
        scheduledPeriod: null,
        activeJobsCount: 0,
        pendingCheckoutOrderId: null,
        eligibility: resolvePlanEligibility({
          activePlan: "pro",
          scheduledPlan: null,
          pendingOrder: null,
        }),
      },
      payments: {
        configured: true,
        environment: "sandbox" as const,
        clientKey: "k",
        snapJsUrl: "u",
      },
    };
    expect(
      resolvePricingPlanAction(getPlanDefinition("pro"), pricingData, "monthly"),
    ).toMatchObject({
      kind: "checkout",
      label: "Renew Pro for next month",
    });
    expect(
      resolvePricingPlanAction(getPlanDefinition("max"), pricingData, "monthly"),
    ).toMatchObject({
      kind: "checkout",
      label: "Upgrade to Max now",
    });
    expect(resolvePricingPlanAction(getPlanDefinition("pro"), pricingData, "yearly")).toMatchObject(
      {
        kind: "unavailable",
        disabled: true,
      },
    );
    expect(
      checkoutRequestSchema.safeParse({ targetPlan: "pro", billingInterval: "yearly" }).success,
    ).toBe(false);
    expect(checkoutRequestSchema.safeParse({ targetPlan: "pro", amountIdr: 1 }).success).toBe(
      false,
    );
  });
});
