import type { PlanId } from "~/features/billing/catalog";
import type { BillingPage } from "~/features/billing/pagination";
import type {
  BillingPeriodSummary,
  CreditLedgerItem,
  PaymentOrderStatus,
  PaymentOrderSummary,
  PaymentReconciliationStatus,
} from "~/features/billing/types";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";

export interface AdminIdentity {
  email: string;
  name: string;
  image: string | null;
}

export interface AdminPage<T> extends BillingPage<T> {
  /** Whether any records exist before filters are applied. */
  hasAny: boolean;
}

export interface AdminOverviewData {
  totalUsers: number;
  activePaidSubscriptions: Record<"pro" | "max", number>;
  activeFreeSubscriptions: number;
  totalActiveScrapeJobs: number;
  totalFailedScrapeJobs24h: number;
  pendingCheckoutOrders: number;
  flaggedReconciliationOrders: number;
  recentAuditLogs: AdminAuditLogItem[];
}

export interface AdminUserListItem {
  id: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  createdAt: string;
  activePlan: PlanId | null;
  availableCredits: number;
  allocatedCredits: number;
  reservedCredits: number;
  consumedCredits: number;
  periodEnd: string | null;
}

export interface AdminAuditLogItem {
  id: string;
  actorEmail: string;
  targetUserId: string | null;
  targetEmail: string | null;
  action: string;
  reason: string;
  creditDelta: number | null;
  createdAt: string;
}

export interface AdminScrapeJobItem {
  id: string;
  userId: string;
  ownerEmail: string;
  sourceUrl: string;
  domain: string;
  mode: ScrapeMode;
  status: ScrapeStatus;
  errorDetail: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A payment order without the fields that would let the reader open its checkout. */
export type AdminPaymentOrder = Omit<
  PaymentOrderSummary,
  "canReopen" | "redirectUrl" | "snapToken"
>;

export interface AdminPaymentOrderItem extends AdminPaymentOrder {
  userId: string;
  ownerEmail: string;
  reconciliationNote: string | null;
}

export interface AdminUserDetailData {
  user: {
    id: string;
    email: string;
    name: string;
    image: string | null;
    emailVerified: boolean;
    createdAt: string;
  };
  activePeriod: BillingPeriodSummary;
  scheduledPeriod: BillingPeriodSummary | null;
  recentPeriods: BillingPeriodSummary[];
  ordersPage: AdminPage<AdminPaymentOrder>;
  ledgerPage: AdminPage<CreditLedgerItem>;
  jobs: AdminScrapeJobItem[];
  auditLogs: AdminAuditLogItem[];
}

export interface AdminUsersFilter {
  search?: string;
  plan?: PlanId;
  page?: number;
  pageSize?: number;
}

export interface AdminPaymentsFilter {
  status?: PaymentOrderStatus;
  reconciliation?: PaymentReconciliationStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface AdminJobsFilter {
  mode?: ScrapeMode;
  status?: ScrapeStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}
