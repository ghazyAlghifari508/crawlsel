import type { PaymentOrderRow } from "~/db/schema";

/** Pure readers for Midtrans notification and status fields. */

type MappedStatus =
  { kind: "mapped"; status: PaymentOrderRow["status"]; isChallenge: boolean } | { kind: "unknown" };

export function mapMidtransStatus(transactionStatus: string, fraudStatus?: string): MappedStatus {
  const txStatus = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (txStatus === "settlement") {
    if (fraud === "deny") return { kind: "mapped", status: "failed", isChallenge: false };
    if (fraud === "challenge") return { kind: "mapped", status: "pending", isChallenge: true };
    return { kind: "mapped", status: "paid", isChallenge: false };
  }
  if (txStatus === "capture") {
    if (fraud === "accept") return { kind: "mapped", status: "paid", isChallenge: false };
    if (fraud === "deny") return { kind: "mapped", status: "failed", isChallenge: false };
    if (fraud === "challenge") return { kind: "mapped", status: "pending", isChallenge: true };
    return { kind: "mapped", status: "pending", isChallenge: false };
  }
  if (txStatus === "pending") return { kind: "mapped", status: "pending", isChallenge: false };
  if (txStatus === "deny" || txStatus === "failure") {
    return { kind: "mapped", status: "failed", isChallenge: false };
  }
  if (txStatus === "cancel") return { kind: "mapped", status: "cancelled", isChallenge: false };
  if (txStatus === "expire") return { kind: "mapped", status: "expired", isChallenge: false };
  if (txStatus === "refund" || txStatus === "partial_refund") {
    return { kind: "mapped", status: "refunded", isChallenge: false };
  }
  if (txStatus === "chargeback" || txStatus === "partial_chargeback") {
    return { kind: "mapped", status: "chargeback", isChallenge: false };
  }
  return { kind: "unknown" };
}

export function isMatchingGrossAmount(grossAmountRaw: string, expectedIdr: number): boolean {
  const trimmed = grossAmountRaw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return false;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && Math.abs(parsed - expectedIdr) < 0.001;
}

export function parseProviderTimestamp(raw: string | undefined, fallback: Date): Date {
  if (!raw) return fallback;
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const withZone = /Z|[+-]\d{2}:?\d{2}$/i.test(normalized) ? normalized : `${normalized}+07:00`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? new Date(ms) : fallback;
}
