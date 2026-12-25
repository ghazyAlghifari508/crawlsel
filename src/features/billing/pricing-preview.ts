/**
 * Presentation-only configuration for the annual pricing preview.
 *
 * The billing backend currently supports monthly periods and manual renewal
 * only. `enabled` is the release switch for the public preview; keep it off in
 * any build where the annual pricing preview must not be advertised, and never
 * wire these values into checkout, subscription periods, or credit allocation.
 */
export const ANNUAL_PRICING_PREVIEW = {
  enabled: true,
  discountPercent: 20,
  monthsPerYear: 12,
} as const;

export type BillingInterval = "monthly" | "yearly";

export const BILLING_INTERVALS = [
  "monthly",
  "yearly",
] as const satisfies readonly BillingInterval[];

export interface AnnualPricePreview {
  /** Discounted monthly equivalent shown as the primary annual price. */
  readonly monthlyEquivalentIdr: number;
  /** Upfront total for twelve months at the preview discount. */
  readonly annualTotalIdr: number;
  /** Difference between twelve monthly charges and the annual total. */
  readonly annualSavingsIdr: number;
}

/**
 * Integer-safe IDR preview calculation. The discount is expressed as a whole
 * percentage so no floating-point money value reaches the UI.
 */
export function getAnnualPricePreview(monthlyPriceIdr: number): AnnualPricePreview {
  const monthly =
    Number.isFinite(monthlyPriceIdr) && monthlyPriceIdr > 0 ? Math.trunc(monthlyPriceIdr) : 0;
  const months = ANNUAL_PRICING_PREVIEW.monthsPerYear;
  const discountedPercent = 100 - ANNUAL_PRICING_PREVIEW.discountPercent;
  const annualTotalIdr = Math.round((monthly * months * discountedPercent) / 100);
  const monthlyEquivalentIdr = Math.round(annualTotalIdr / months);
  const annualSavingsIdr = monthly * months - annualTotalIdr;

  return { monthlyEquivalentIdr, annualTotalIdr, annualSavingsIdr };
}
