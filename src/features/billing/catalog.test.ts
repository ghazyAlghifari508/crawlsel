import { describe, expect, it } from "vitest";
import {
  estimateExtractionCredits,
  formatIdr,
  getPaidPlanDefinition,
  getPlanDefinition,
  getPublicPricingCatalog,
  isPaidPlanId,
  isPlanId,
  PRICING_CATALOG,
} from "~/features/billing/catalog";
import { ANNUAL_PRICING_PREVIEW, getAnnualPricePreview } from "~/features/billing/pricing-preview";

describe("authoritative pricing catalog", () => {
  it("defines the exact approved plans, prices, credits, and entitlements", () => {
    expect(getPlanDefinition("free")).toMatchObject({
      id: "free",
      name: "Free",
      monthlyPriceIdr: 0,
      monthlyCredits: 50,
      billingInterval: "monthly",
      paymentRequired: false,
      entitlements: {
        concurrentJobs: 1,
        maxPagesPerCrawl: 10,
        supportedModes: ["design", "html", "crawl", "images"],
        visualSitemap: true,
        websiteBlueprint: true,
        extractionHistory: true,
        copyAndDownload: true,
      },
    });

    expect(getPaidPlanDefinition("pro")).toMatchObject({
      id: "pro",
      name: "Pro",
      monthlyPriceIdr: 49_000,
      monthlyCredits: 1_000,
      billingInterval: "monthly",
      paymentRequired: true,
      entitlements: {
        concurrentJobs: 2,
        maxPagesPerCrawl: 30,
        supportedModes: ["design", "html", "crawl", "images"],
      },
    });

    expect(getPaidPlanDefinition("max")).toMatchObject({
      id: "max",
      name: "Max",
      monthlyPriceIdr: 129_000,
      monthlyCredits: 3_000,
      billingInterval: "monthly",
      paymentRequired: true,
      entitlements: {
        concurrentJobs: 4,
        maxPagesPerCrawl: 50,
        supportedModes: ["design", "html", "crawl", "images"],
      },
    });

    for (const plan of Object.values(PRICING_CATALOG)) {
      expect(Number.isInteger(plan.monthlyPriceIdr)).toBe(true);
      expect(Number.isInteger(plan.monthlyCredits)).toBe(true);
      expect(plan.entitlements.supportedModes).toHaveLength(4);
    }
  });

  it("calculates exact fixed and per-page extraction credit estimates", () => {
    expect(estimateExtractionCredits({ mode: "html" })).toMatchObject({
      kind: "fixed",
      reservedCredits: 2,
      minimumCredits: 2,
      includesEnrichment: false,
    });
    expect(estimateExtractionCredits({ mode: "images" })).toMatchObject({
      kind: "fixed",
      reservedCredits: 3,
      minimumCredits: 3,
      includesEnrichment: false,
    });
    expect(estimateExtractionCredits({ mode: "design" })).toMatchObject({
      kind: "fixed",
      reservedCredits: 5,
      minimumCredits: 5,
      includesEnrichment: true,
    });
    expect(estimateExtractionCredits({ mode: "crawl", maxPages: 30 })).toMatchObject({
      kind: "per_page",
      reservedCredits: 30,
      minimumCredits: 0,
      includesEnrichment: false,
    });
  });

  it("calculates the approved annual preview with integer IDR values", () => {
    expect(ANNUAL_PRICING_PREVIEW.discountPercent).toBe(20);
    expect(getAnnualPricePreview(0)).toEqual({
      monthlyEquivalentIdr: 0,
      annualTotalIdr: 0,
      annualSavingsIdr: 0,
    });
    expect(getAnnualPricePreview(49_000)).toEqual({
      monthlyEquivalentIdr: 39_200,
      annualTotalIdr: 470_400,
      annualSavingsIdr: 117_600,
    });
    expect(getAnnualPricePreview(129_000)).toEqual({
      monthlyEquivalentIdr: 103_200,
      annualTotalIdr: 1_238_400,
      annualSavingsIdr: 309_600,
    });
  });

  it("projects safe public pricing without annual billing or rollover", () => {
    const catalog = getPublicPricingCatalog();
    expect(catalog.currency).toBe("IDR");
    expect(catalog.billingInterval).toBe("monthly");
    expect(catalog.policies).toEqual({
      manualMonthlyRenewal: true,
      creditRollover: false,
      immediateFullPriceUpgrade: true,
    });
    expect(catalog.plans.map((plan) => plan.id)).toEqual(["free", "pro", "max"]);
    expect(formatIdr(49_000)).toBe("Rp49,000");
    expect(isPlanId("free")).toBe(true);
    expect(isPlanId("enterprise")).toBe(false);
    expect(isPaidPlanId("free")).toBe(false);
    expect(isPaidPlanId("pro")).toBe(true);
    expect(isPaidPlanId("max")).toBe(true);
  });
});
