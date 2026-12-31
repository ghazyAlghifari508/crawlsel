import type { PlanId } from "~/features/billing/catalog";
import type {
  CreditLedgerEntryType,
  PaymentOrderStatus,
  PaymentReconciliationStatus,
  PurchaseKind,
} from "~/features/billing/types";

export function formatUtc(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  });
}

export function formatShortUtcDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatUtcTime(iso: string | null): string {
  if (!iso) return "—";
  const time = new Date(iso).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  });
  return `${time} UTC`;
}

export function formatUtcDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const end = new Date(endIso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${start} – ${end} UTC`;
}

const PLAN_LABELS: Record<PlanId, string> = {
  free: "Free",
  pro: "Pro",
  max: "Max",
};

export function formatPlanLabel(plan: PlanId | null): string {
  return plan ? PLAN_LABELS[plan] : "None";
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  credit_adjustment: "Credit adjustment",
  payment_reconcile: "Payment verified",
  reconciliation_resolve: "Review resolved",
  template_publish: "Template published",
  template_unpublish: "Template unpublished",
  template_delete: "Template deleted",
};

export function formatAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action.replaceAll("_", " ");
}

const PAYMENT_STATUS_LABELS: Record<PaymentOrderStatus, string> = {
  creating_payment: "Creating",
  pending: "Pending",
  paid: "Paid",
  failed: "Failed",
  expired: "Expired",
  cancelled: "Cancelled",
  refunded: "Refunded",
  chargeback: "Chargeback",
};

export function formatPaymentStatus(status: PaymentOrderStatus): string {
  return PAYMENT_STATUS_LABELS[status];
}

const RECON_LABELS: Record<PaymentReconciliationStatus, string> = {
  not_required: "—",
  pending_review: "Pending review",
  resolved: "Resolved",
};

export function formatReconciliationStatus(status: PaymentReconciliationStatus): string {
  return RECON_LABELS[status];
}

const PURCHASE_KIND_LABELS: Record<PurchaseKind, string> = {
  activation: "Activation",
  renewal: "Renewal",
  upgrade: "Upgrade",
  scheduled_downgrade: "Scheduled downgrade",
};

export function formatPurchaseKind(kind: PurchaseKind): string {
  return PURCHASE_KIND_LABELS[kind];
}

const LEDGER_EVENT_LABELS: Record<CreditLedgerEntryType, string> = {
  allocation: "Allocation",
  reservation: "Reservation",
  consumption: "Consumption",
  release: "Release",
  admin_adjustment: "Admin adjustment",
};

export function formatLedgerEvent(entryType: CreditLedgerEntryType): string {
  return LEDGER_EVENT_LABELS[entryType];
}

export function formatSignedInteger(value: number): string {
  return value.toLocaleString("en-US", { signDisplay: "exceptZero" });
}

/** Derives concise fallback initials from real account name or email. */
export function adminAccountInitials(name: string, email: string): string {
  const source = name.trim() || (email.split("@")[0]?.trim() ?? "");
  const parts = source.split(/[\s._+-]+/).filter(Boolean);
  const letters = parts
    .slice(0, 2)
    .map((part) => [...part][0] ?? "")
    .join("")
    .toUpperCase();
  return letters || source.slice(0, 1).toUpperCase() || "?";
}
