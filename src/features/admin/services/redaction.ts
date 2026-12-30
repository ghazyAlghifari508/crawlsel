import type { AdminPaymentOrder } from "~/features/admin/types";
import type { PaymentOrderSummary } from "~/features/billing/types";

/** Drops the fields that would let the reader open another user's checkout. */
export function toAdminPaymentOrder(order: PaymentOrderSummary): AdminPaymentOrder {
  const { canReopen, redirectUrl, snapToken, ...visible } = order;
  return visible;
}

/** Where a job pointed, without credentials, query string or fragment. */
export function redactSourceUrl(raw: string): string {
  const url = URL.parse(raw);
  return url ? `${url.origin}${url.pathname}` : "";
}
