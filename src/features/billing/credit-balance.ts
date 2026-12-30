import type { BillingPeriodSummary } from "./types";

export function effectiveCreditAllocation(
  period: Pick<BillingPeriodSummary, "allocatedCredits" | "adjustedCredits">,
): number {
  return Math.max(0, period.allocatedCredits + period.adjustedCredits);
}

export function creditBalancePercent(available: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, (available / total) * 100)) : 0;
}
