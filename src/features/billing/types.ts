import type {
  PaidPlanId,
  PlanCatalogEntry,
  PlanId,
  PublicPricingCatalog,
} from "~/features/billing/catalog";
import type { ScrapeMode } from "~/features/scrape/types/status";
import type { BillingPageResult } from "./pagination";

export type BillingPeriodStatus = "active" | "scheduled" | "expired" | "superseded";

export type PurchaseKind = "activation" | "renewal" | "upgrade" | "scheduled_downgrade";

export type PaymentOrderStatus =
  | "creating_payment"
  | "pending"
  | "paid"
  | "failed"
  | "expired"
  | "cancelled"
  | "refunded"
  | "chargeback";

export type PaymentReconciliationStatus = "not_required" | "pending_review" | "resolved";

export type CreditLedgerEntryType =
  "allocation" | "reservation" | "consumption" | "release" | "admin_adjustment";

export interface BillingPeriodSummary {
  id: string;
  plan: PlanId;
  planName: string;
  status: BillingPeriodStatus;
  periodStart: string;
  periodEnd: string;
  allocatedCredits: number;
  adjustedCredits: number;
  consumedCredits: number;
  reservedCredits: number;
  availableCredits: number;
  concurrentJobsLimit: number;
  maxPagesPerCrawl: number;
  priceIdrSnapshot: number;
  allocationGrantedAt: string | null;
  isPaymentBacked?: boolean;
}

export interface PlanActionEligibility {
  targetPlan: PaidPlanId;
  allowed: boolean;
  purchaseKind: PurchaseKind | null;
  reasonCode:
    | "eligible"
    | "already_scheduled"
    | "conflicting_scheduled_period"
    | "pending_checkout_exists";
  message: string;
  priceIdr: number;
  monthlyCredits: number;
  startsImmediately: boolean;
  replacesCurrentCredits: boolean;
}

export interface BillingAccountSummary {
  currentPlan: PlanId;
  planCatalog: PlanCatalogEntry;
  activePeriod: BillingPeriodSummary;
  scheduledPeriod: BillingPeriodSummary | null;
  activeJobsCount: number;
  pendingCheckoutOrderId: string | null;
  previousPaidPeriod?: { planName: string; periodEnd: string } | null;
  eligibility: Record<PaidPlanId, PlanActionEligibility>;
}

export interface PaymentOrderSummary {
  id: string;
  orderId: string;
  targetPlan: PaidPlanId;
  purchaseKind: PurchaseKind;
  amountIdr: number;
  currency: string;
  status: PaymentOrderStatus;
  reconciliationStatus: PaymentReconciliationStatus;
  providerTransactionId: string | null;
  providerPaymentType: string | null;
  canReopen: boolean;
  redirectUrl: string | null;
  snapToken: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export type BillingPaymentOrder = Omit<
  PaymentOrderSummary,
  "providerTransactionId" | "providerPaymentType"
>;

export interface CreditLedgerItem {
  id: string;
  entryType: CreditLedgerEntryType;
  amount: number;
  availableDelta: number;
  reservedDelta: number;
  consumedDelta: number;
  reason: string;
  billingPeriodId: string;
  scrapeReference: string | null;
  scrapeDomain: string | null;
  scrapeMode: ScrapeMode | null;
  paymentOrderId: string | null;
  createdAt: string;
}

export type CreditActivityKind = "extraction" | "allocation" | "adjustment";

export type CreditActivityState =
  | "pending"
  | "settled"
  | "partially_returned"
  | "returned"
  | "allocated"
  | "adjusted"
  | "legacy_consumed"
  | "legacy_released";

export interface CreditActivityEntryDetail {
  id: string;
  entryType: CreditLedgerEntryType;
  amount: number;
  availableDelta: number;
  reservedDelta: number;
  consumedDelta: number;
  reason: string;
  createdAt: string;
}

export interface CreditActivityItem {
  id: string;
  correlated: boolean;
  kind: CreditActivityKind;
  state: CreditActivityState;
  occurredAt: string;
  billingPeriodId: string;
  billingPeriodPlan: PlanId | null;
  billingPeriodPaymentBacked: boolean;
  scrapeMode: ScrapeMode | null;
  scrapeDomain: string | null;
  scrapeReference: string | null;
  creditOperationId: string | null;
  operationStatus: "reserved" | "settled" | "released" | null;
  reservedCredits: number;
  consumedCredits: number;
  returnedCredits: number;
  openReservedCredits: number;
  netAvailableDelta: number;
  finalCreditCost: number | null;
  returnedToClosedPeriod: boolean;
  primaryReason: string;
  paymentOrderId: string | null;
  entries: CreditActivityEntryDetail[];
}

export interface PublicPaymentClientConfig {
  configured: boolean;
  environment: "sandbox" | "production";
  clientKey: string | null;
  snapJsUrl: string | null;
}

export interface PricingPageData {
  catalog: PublicPricingCatalog;
  payments: PublicPaymentClientConfig;
  billing: BillingAccountSummary | null;
}

export interface AccountBillingData {
  payments: PublicPaymentClientConfig;
  billing: BillingAccountSummary;
  orders: BillingPageResult<BillingPaymentOrder>;
  activity: BillingPageResult<CreditActivityItem>;
  highlightedOrder: BillingPaymentOrder | null;
}

export interface WorkspaceBillingSnapshot {
  plan: PlanId;
  planName: string;
  availableCredits: number;
  allocatedCredits: number;
  effectiveAllocatedCredits: number;
  planChangeAvailable: boolean;
  reservedCredits: number;
  consumedCredits: number;
  concurrentJobsLimit: number;
  maxPagesPerCrawl: number;
  activeJobsCount: number;
  periodEnd: string;
}
