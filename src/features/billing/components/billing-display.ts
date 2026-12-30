import type {
  BillingPeriodSummary,
  CreditActivityItem,
  CreditActivityState,
  CreditLedgerEntryType,
} from "~/features/billing/types";
import type { ScrapeMode } from "~/features/scrape/types/status";

const UNICODE_MINUS = "\u2212";

export function formatBillingDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  });
}

export function formatSignedCredits(value: number): string {
  const abs = Math.abs(Math.trunc(value)).toLocaleString("en-US");
  if (value > 0) return `+${abs}`;
  if (value < 0) return `${UNICODE_MINUS}${abs}`;
  return "0";
}

function addUtcMonth(anchor: Date, targetDay?: number): Date {
  const dayPreference = targetDay ?? anchor.getUTCDate();
  const totalMonths = anchor.getUTCFullYear() * 12 + anchor.getUTCMonth() + 1;
  const year = Math.floor(totalMonths / 12);
  const month = totalMonths % 12;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(Math.max(1, dayPreference), daysInMonth);
  return new Date(
    Date.UTC(
      year,
      month,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/**
 * Checks whether a billing period matches exactly one UTC calendar month
 * (including month-end anchored rollovers such as Feb 28/29 -> Mar 29..31).
 */
export function isSingleCalendarMonthPeriod(startIso: string, endIso: string): boolean {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return false;
  }
  if (end.getTime() === addUtcMonth(start).getTime()) return true;
  const lastDayOfStartMonth = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  if (start.getUTCDate() === lastDayOfStartMonth) {
    for (let anchorDay = start.getUTCDate() + 1; anchorDay <= 31; anchorDay++) {
      if (end.getTime() === addUtcMonth(start, anchorDay).getTime()) return true;
    }
  }
  return false;
}

export interface SubscriptionMetadataPresentation {
  accessLine: string | null;
  facts: Array<{ label: string; value: string }>;
}

/**
 * Produces honest, neutral subscription metadata from authoritative period
 * fields without inferring paid intervals from credit counts or 1-year spans.
 */
export function describeSubscriptionMetadata(
  active: BillingPeriodSummary,
): SubscriptionMetadataPresentation {
  const endDate = formatBillingDate(active.periodEnd);
  if (active.plan === "free") {
    return {
      accessLine: endDate ? `Credit period ends ${endDate} (UTC)` : null,
      facts: [{ label: "Renewal", value: "No charge" }],
    };
  }

  const confirmedMonthly =
    active.isPaymentBacked === true &&
    isSingleCalendarMonthPeriod(active.periodStart, active.periodEnd);

  const facts: Array<{ label: string; value: string }> = [];
  if (confirmedMonthly) {
    facts.push({ label: "Billing", value: "Monthly" });
  }
  facts.push({ label: "Renewal", value: "Manual" });

  return {
    accessLine: endDate ? `Access until ${endDate} (UTC)` : null,
    facts,
  };
}

const WORKFLOW_TITLES: Record<ScrapeMode, string> = {
  html: "HTML extraction",
  images: "Image extraction",
  design: "DESIGN.md extraction",
  crawl: "Website crawl",
};

const ACTIVITY_STATE_LABELS: Record<CreditActivityState, string> = {
  pending: "Pending",
  settled: "Completed",
  partially_returned: "Partially returned",
  returned: "Returned",
  allocated: "Allocated",
  adjusted: "Adjusted",
  legacy_consumed: "Consumed",
  legacy_released: "Returned",
};

export const LEDGER_EVENT_LABELS: Record<CreditLedgerEntryType, string> = {
  allocation: "Allocation",
  reservation: "Reserved",
  consumption: "Consumed",
  release: "Returned",
  admin_adjustment: "Adjustment",
};

export function describeActivityState(state: CreditActivityState): string {
  return ACTIVITY_STATE_LABELS[state];
}

export interface CreditActivityPresentation {
  title: string;
  secondary: string | null;
  credits: string;
  creditsNote: string | null;
  isPending: boolean;
}

export function describeCreditActivityItem(item: CreditActivityItem): CreditActivityPresentation {
  const planName =
    item.billingPeriodPlan === "free"
      ? "Free plan"
      : item.billingPeriodPlan === "pro"
        ? "Pro plan"
        : item.billingPeriodPlan === "max"
          ? "Max plan"
          : null;

  if (item.kind === "allocation") {
    const title = item.billingPeriodPaymentBacked
      ? "Subscription credit allocation"
      : item.billingPeriodPlan === "free"
        ? "Free credit allocation"
        : "Manual credit allocation";
    return {
      title,
      secondary: planName,
      credits: formatSignedCredits(item.netAvailableDelta),
      creditsNote: null,
      isPending: false,
    };
  }

  if (item.kind === "adjustment") {
    return {
      title: "Credit adjustment",
      secondary: item.primaryReason || null,
      credits: formatSignedCredits(item.netAvailableDelta),
      creditsNote: null,
      isPending: false,
    };
  }

  const workflow = item.scrapeMode ? WORKFLOW_TITLES[item.scrapeMode] : null;
  const fallbackTitle =
    item.state === "pending"
      ? "Credit reservation"
      : item.state === "legacy_released"
        ? "Credits returned"
        : "Credit consumption";
  const title = workflow ?? fallbackTitle;
  const secondary = item.scrapeDomain ?? (item.correlated ? null : "Legacy record");

  if (item.state === "pending") {
    const pendingAmount = item.openReservedCredits || item.reservedCredits;
    return {
      title,
      secondary,
      credits: `${pendingAmount.toLocaleString("en-US")} reserved`,
      creditsNote: null,
      isPending: true,
    };
  }

  if (item.state === "returned") {
    return {
      title,
      secondary,
      credits: "0",
      creditsNote: item.returnedToClosedPeriod ? "Returned (closed period)" : "Returned",
      isPending: false,
    };
  }

  if (item.state === "legacy_released") {
    return {
      title,
      secondary,
      credits: formatSignedCredits(item.returnedCredits),
      creditsNote: item.returnedToClosedPeriod ? "Closed period" : "Returned",
      isPending: false,
    };
  }

  const cost = item.finalCreditCost ?? item.consumedCredits;
  return {
    title,
    secondary,
    credits: cost > 0 ? formatSignedCredits(-cost) : "0",
    creditsNote: item.state === "legacy_consumed" ? "Legacy entry" : null,
    isPending: false,
  };
}
