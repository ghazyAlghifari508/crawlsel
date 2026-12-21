import { z } from "zod";
import { SCRAPE_MODES, type ScrapeMode } from "~/features/scrape/types/status";

export const PLAN_IDS = ["free", "pro", "max"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ["pro", "max"] as const;
export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export const planIdSchema = z.enum(PLAN_IDS);
export const paidPlanIdSchema = z.enum(PAID_PLAN_IDS);

export interface PlanEntitlements {
  readonly concurrentJobs: number;
  readonly maxPagesPerCrawl: number;
  readonly supportedModes: readonly ScrapeMode[];
  readonly visualSitemap: boolean;
  readonly websiteBlueprint: boolean;
  readonly extractionHistory: boolean;
  readonly copyAndDownload: boolean;
}

export interface PlanCatalogEntry {
  readonly id: PlanId;
  readonly name: string;
  readonly tagline: string;
  readonly monthlyPriceIdr: number;
  readonly monthlyCredits: number;
  readonly billingInterval: "monthly";
  readonly paymentRequired: boolean;
  readonly entitlements: PlanEntitlements;
}

/**
 * Authoritative server-side pricing and entitlement catalog for Crawlsel.
 * All public pricing, checkout totals, period allocations, and entitlement
 * limits must be derived from this module — never duplicated elsewhere.
 */
export const PRICING_CATALOG: Readonly<Record<PlanId, PlanCatalogEntry>> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Essential monthly allowance to inspect and extract public websites.",
    monthlyPriceIdr: 0,
    monthlyCredits: 50,
    billingInterval: "monthly",
    paymentRequired: false,
    entitlements: {
      concurrentJobs: 1,
      maxPagesPerCrawl: 10,
      supportedModes: [...SCRAPE_MODES],
      visualSitemap: true,
      websiteBlueprint: true,
      extractionHistory: true,
      copyAndDownload: true,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "Expanded monthly credits, parallel extractions, and deeper site crawls.",
    monthlyPriceIdr: 49_000,
    monthlyCredits: 1_000,
    billingInterval: "monthly",
    paymentRequired: true,
    entitlements: {
      concurrentJobs: 2,
      maxPagesPerCrawl: 30,
      supportedModes: [...SCRAPE_MODES],
      visualSitemap: true,
      websiteBlueprint: true,
      extractionHistory: true,
      copyAndDownload: true,
    },
  },
  max: {
    id: "max",
    name: "Max",
    tagline: "Highest concurrency, maximum 50-page crawls, and 3,000 monthly credits.",
    monthlyPriceIdr: 129_000,
    monthlyCredits: 3_000,
    billingInterval: "monthly",
    paymentRequired: true,
    entitlements: {
      concurrentJobs: 4,
      maxPagesPerCrawl: 50,
      supportedModes: [...SCRAPE_MODES],
      visualSitemap: true,
      websiteBlueprint: true,
      extractionHistory: true,
      copyAndDownload: true,
    },
  },
} as const;

export type ExtractionCreditCostSpec =
  | {
      readonly mode: "html" | "images" | "design";
      readonly kind: "fixed";
      readonly credits: number;
      readonly unitLabel: string;
    }
  | {
      readonly mode: "crawl";
      readonly kind: "per_page";
      readonly creditsPerPage: number;
      readonly unitLabel: string;
    };

export const EXTRACTION_CREDIT_COSTS = {
  html: {
    mode: "html",
    kind: "fixed",
    credits: 2,
    unitLabel: "extraction",
  },
  images: {
    mode: "images",
    kind: "fixed",
    credits: 3,
    unitLabel: "extraction",
  },
  design: {
    mode: "design",
    kind: "fixed",
    credits: 5,
    unitLabel: "extraction",
  },
  crawl: {
    mode: "crawl",
    kind: "per_page",
    creditsPerPage: 1,
    unitLabel: "successfully extracted page",
  },
} as const satisfies Readonly<Record<ScrapeMode, ExtractionCreditCostSpec>>;

export interface ExtractionCreditEstimate {
  readonly mode: ScrapeMode;
  readonly kind: "fixed" | "per_page";
  readonly reservedCredits: number;
  readonly minimumCredits: number;
  readonly unitLabel: string;
  readonly includesEnrichment: boolean;
}

export interface PublicPricingCatalog {
  readonly currency: "IDR";
  readonly billingInterval: "monthly";
  readonly policies: {
    readonly manualMonthlyRenewal: true;
    readonly creditRollover: false;
    readonly immediateFullPriceUpgrade: true;
  };
  readonly plans: readonly PlanCatalogEntry[];
  readonly modeCosts: readonly ExtractionCreditCostSpec[];
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && Object.hasOwn(PRICING_CATALOG, value);
}

export function isPaidPlanId(value: unknown): value is PaidPlanId {
  return value === "pro" || value === "max";
}

export function getPlanDefinition(planId: PlanId): PlanCatalogEntry {
  return PRICING_CATALOG[planId];
}

export function getPaidPlanDefinition(planId: PaidPlanId): PlanCatalogEntry {
  return PRICING_CATALOG[planId];
}

export function getPublicPricingCatalog(): PublicPricingCatalog {
  return {
    currency: "IDR",
    billingInterval: "monthly",
    policies: {
      manualMonthlyRenewal: true,
      creditRollover: false,
      immediateFullPriceUpgrade: true,
    },
    plans: PLAN_IDS.map((id) => PRICING_CATALOG[id]),
    modeCosts: [
      EXTRACTION_CREDIT_COSTS.html,
      EXTRACTION_CREDIT_COSTS.images,
      EXTRACTION_CREDIT_COSTS.design,
      EXTRACTION_CREDIT_COSTS.crawl,
    ],
  };
}

/**
 * Authoritative credit requirement calculation from mode and validated
 * settings. Crawl Website reserves 1 credit per allowed page and settles
 * against actual unique successfully extracted pages.
 */
export function estimateExtractionCredits(
  input: { mode: "html" | "images" | "design" } | { mode: "crawl"; maxPages: number },
): ExtractionCreditEstimate {
  if (input.mode === "crawl") {
    const pages = Math.max(1, Math.floor(input.maxPages));
    const perPage = EXTRACTION_CREDIT_COSTS.crawl.creditsPerPage;
    return {
      mode: "crawl",
      kind: "per_page",
      reservedCredits: pages * perPage,
      minimumCredits: 0,
      unitLabel: EXTRACTION_CREDIT_COSTS.crawl.unitLabel,
      includesEnrichment: false,
    };
  }
  const spec = EXTRACTION_CREDIT_COSTS[input.mode];
  return {
    mode: input.mode,
    kind: "fixed",
    reservedCredits: spec.credits,
    minimumCredits: spec.credits,
    unitLabel: spec.unitLabel,
    includesEnrichment: input.mode === "design",
  };
}

export function formatIdr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  return `Rp${safe.toLocaleString("en-US")}`;
}
