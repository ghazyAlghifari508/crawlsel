import type { PlanId } from "~/features/billing/catalog";
import type {
  CreditActivityEntryDetail,
  CreditActivityItem,
  CreditActivityKind,
  CreditActivityState,
  CreditLedgerEntryType,
} from "~/features/billing/types";
import type { ScrapeMode } from "~/features/scrape/types/status";

export interface RawActivityDetailRow {
  id: string;
  entryType: CreditLedgerEntryType;
  amount: number;
  availableDelta: number;
  reservedDelta: number;
  consumedDelta: number;
  reason: string;
  billingPeriodId: string;
  billingPeriodPlan: PlanId | null;
  billingPeriodPaymentOrderId: string | null;
  creditOperationId: string | null;
  operationId: string | null;
  operationStatus: "reserved" | "settled" | "released" | null;
  scrapeReference: string | null;
  scrapeMode: ScrapeMode | null;
  scrapeDomain: string | null;
  paymentOrderId: string | null;
  createdAt: Date;
}

export interface ActivityKeyEntry {
  activityKey: string;
  activityKind: CreditActivityKind;
  occurredAt: string;
}

function rowActivityKey(row: RawActivityDetailRow): string {
  return row.creditOperationId !== null && row.operationId !== null
    ? `op:${row.operationId}`
    : `entry:${row.id}`;
}

function toEntryDetail(row: RawActivityDetailRow): CreditActivityEntryDetail {
  return {
    id: row.id,
    entryType: row.entryType,
    amount: row.amount,
    availableDelta: row.availableDelta,
    reservedDelta: row.reservedDelta,
    consumedDelta: row.consumedDelta,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

function projectCorrelatedGroup(
  keyEntry: ActivityKeyEntry,
  rows: RawActivityDetailRow[],
): CreditActivityItem {
  const first = rows[0];
  if (!first) {
    throw new Error(`Expected ledger rows for correlated activity ${keyEntry.activityKey}`);
  }
  let reservedCredits = 0;
  let consumedCredits = 0;
  let returnedCredits = 0;
  let reservedDeltaSum = 0;
  let netAvailableDelta = 0;
  let returnedToClosedPeriod = false;
  let latestCreatedAt = first.createdAt.getTime();
  let occurredAt = first.createdAt.toISOString();
  let settlementReason: string | null = null;

  for (const row of rows) {
    if (row.entryType === "reservation") reservedCredits += row.amount;
    if (row.entryType === "consumption") {
      consumedCredits += row.amount;
      settlementReason = row.reason;
    }
    if (row.entryType === "release") {
      returnedCredits += row.amount;
      if (row.reason.includes("closed billing period")) {
        returnedToClosedPeriod = true;
      }
      if (!settlementReason) settlementReason = row.reason;
    }
    reservedDeltaSum += row.reservedDelta;
    netAvailableDelta += row.availableDelta;
    const ms = row.createdAt.getTime();
    if (ms >= latestCreatedAt) {
      latestCreatedAt = ms;
      occurredAt = row.createdAt.toISOString();
    }
  }

  const openReservedCredits = Math.max(0, reservedDeltaSum);
  const operationStatus = first.operationStatus;
  let state: CreditActivityState;
  let finalCreditCost: number | null;

  if (openReservedCredits > 0 || operationStatus === "reserved") {
    state = "pending";
    finalCreditCost = null;
  } else if (consumedCredits > 0 && returnedCredits > 0) {
    state = "partially_returned";
    finalCreditCost = consumedCredits;
  } else if (consumedCredits > 0) {
    state = "settled";
    finalCreditCost = consumedCredits;
  } else if (returnedCredits > 0) {
    state = "returned";
    finalCreditCost = 0;
  } else {
    state = "settled";
    finalCreditCost = consumedCredits;
  }

  return {
    id: keyEntry.activityKey,
    correlated: true,
    kind: "extraction",
    state,
    occurredAt,
    billingPeriodId: first.billingPeriodId,
    billingPeriodPlan: first.billingPeriodPlan,
    billingPeriodPaymentBacked: first.billingPeriodPaymentOrderId !== null,
    scrapeMode: first.scrapeMode,
    scrapeDomain: first.scrapeDomain,
    scrapeReference: first.scrapeReference,
    creditOperationId: first.operationId,
    operationStatus,
    reservedCredits,
    consumedCredits,
    returnedCredits,
    openReservedCredits,
    netAvailableDelta,
    finalCreditCost,
    returnedToClosedPeriod,
    primaryReason: settlementReason ?? first.reason,
    paymentOrderId: first.paymentOrderId,
    entries: rows.map(toEntryDetail),
  };
}

function projectUncorrelatedRow(
  keyEntry: ActivityKeyEntry,
  row: RawActivityDetailRow,
): CreditActivityItem {
  let kind: CreditActivityKind = "extraction";
  let state: CreditActivityState = "legacy_consumed";
  let reservedCredits = 0;
  let consumedCredits = 0;
  let returnedCredits = 0;
  let openReservedCredits = 0;
  let finalCreditCost: number | null = null;
  let returnedToClosedPeriod = false;

  switch (row.entryType) {
    case "allocation":
      kind = "allocation";
      state = "allocated";
      break;
    case "admin_adjustment":
      kind = "adjustment";
      state = "adjusted";
      break;
    case "reservation":
      kind = "extraction";
      state = "pending";
      reservedCredits = row.amount;
      openReservedCredits = row.amount;
      break;
    case "consumption":
      kind = "extraction";
      state = "legacy_consumed";
      consumedCredits = row.amount;
      finalCreditCost = row.consumedDelta;
      break;
    case "release":
      kind = "extraction";
      state = "legacy_released";
      returnedCredits = row.amount;
      returnedToClosedPeriod = row.reason.includes("closed billing period");
      break;
  }

  return {
    id: keyEntry.activityKey,
    correlated: false,
    kind,
    state,
    occurredAt: row.createdAt.toISOString(),
    billingPeriodId: row.billingPeriodId,
    billingPeriodPlan: row.billingPeriodPlan,
    billingPeriodPaymentBacked:
      row.paymentOrderId !== null || row.billingPeriodPaymentOrderId !== null,
    scrapeMode: row.scrapeMode,
    scrapeDomain: row.scrapeDomain,
    scrapeReference: row.scrapeReference,
    creditOperationId: null,
    operationStatus: null,
    reservedCredits,
    consumedCredits,
    returnedCredits,
    openReservedCredits,
    netAvailableDelta: row.availableDelta,
    finalCreditCost,
    returnedToClosedPeriod,
    primaryReason: row.reason,
    paymentOrderId: row.paymentOrderId,
    entries: [toEntryDetail(row)],
  };
}

/**
 * Pure read-model projection from owner-scoped ledger rows into ordered logical
 * activities. Only correlates entries that share a verified non-null
 * `credit_operation_id` matching an owner-scoped `credit_operations` row.
 */
export function projectCreditActivities(
  pageKeys: ActivityKeyEntry[],
  detailRows: RawActivityDetailRow[],
): CreditActivityItem[] {
  const grouped = new Map<string, RawActivityDetailRow[]>();
  for (const row of detailRows) {
    const key = rowActivityKey(row);
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const items: CreditActivityItem[] = [];
  for (const keyEntry of pageKeys) {
    const rows = grouped.get(keyEntry.activityKey);
    if (!rows || rows.length === 0) continue;
    rows.sort((a, b) => {
      const diff = a.createdAt.getTime() - b.createdAt.getTime();
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
    if (keyEntry.activityKey.startsWith("op:")) {
      items.push(projectCorrelatedGroup(keyEntry, rows));
    } else {
      const single = rows[0];
      if (single) items.push(projectUncorrelatedRow(keyEntry, single));
    }
  }
  return items;
}
