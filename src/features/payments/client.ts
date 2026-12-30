import type { PaidPlanId } from "~/features/billing/catalog";
import type { BillingAccountSummary, PaymentOrderSummary } from "~/features/billing/types";

export class PaymentClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "PaymentClientError";
    this.code = code;
    this.status = status;
  }
}

interface SnapResult {
  order_id?: string;
  transaction_status?: string;
  status_message?: string;
}

interface SnapCallbacks {
  onSuccess?: (result: SnapResult) => void;
  onPending?: (result: SnapResult) => void;
  onError?: (result: SnapResult) => void;
  onClose?: () => void;
}

declare global {
  interface Window {
    snap?: {
      pay(token: string, callbacks?: SnapCallbacks): void;
    };
  }
}

async function readError(response: Response): Promise<PaymentClientError> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const obj = typeof payload === "object" && payload !== null ? payload : {};
  const error = Reflect.get(obj, "error");
  const code = Reflect.get(obj, "code");
  return new PaymentClientError(
    typeof error === "string" ? error : "Payment request failed.",
    typeof code === "string" ? code : "PAYMENT_ERROR",
    response.status,
  );
}

export async function requestPlanCheckout(
  targetPlan: PaidPlanId,
  idempotencyKey: string,
): Promise<{ order: PaymentOrderSummary; reused: boolean }> {
  const response = await fetch("/api/payments/checkout", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ targetPlan }),
  });
  if (!response.ok) {
    throw await readError(response);
  }
  return (await response.json()) as { order: PaymentOrderSummary; reused: boolean };
}

export async function syncPaymentOrder(
  orderId: string,
): Promise<{ order: PaymentOrderSummary; billing: BillingAccountSummary }> {
  const response = await fetch(`/api/payments/orders/${encodeURIComponent(orderId)}/sync`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await readError(response);
  }
  return (await response.json()) as { order: PaymentOrderSummary; billing: BillingAccountSummary };
}

async function loadSnapJs(snapJsUrl: string, clientKey: string): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (window.snap && typeof window.snap.pay === "function") return true;

  const existing = document.querySelector<HTMLScriptElement>(`script[src="${snapJsUrl}"]`);
  if (existing) {
    await new Promise<void>((resolve) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => resolve(), { once: true });
      window.setTimeout(resolve, 4_000);
    });
    return Boolean(window.snap && typeof window.snap.pay === "function");
  }

  return new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = snapJsUrl;
    script.async = true;
    script.setAttribute("data-client-key", clientKey);
    script.onload = () => resolve(Boolean(window.snap && typeof window.snap.pay === "function"));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function launchSnapCheckout(input: {
  order: Pick<PaymentOrderSummary, "orderId" | "snapToken" | "redirectUrl">;
  snapJsUrl: string | null;
  clientKey: string | null;
  onSettled: (orderId: string) => void;
  onFallbackRedirect: (redirectUrl: string) => void;
  onUnavailable: (message: string) => void;
}): void {
  if (!input.order.snapToken || !input.snapJsUrl || !input.clientKey) {
    if (input.order.redirectUrl) {
      input.onFallbackRedirect(input.order.redirectUrl);
    } else {
      input.onUnavailable("Payment session token is missing.");
    }
    return;
  }

  void loadSnapJs(input.snapJsUrl, input.clientKey).then((loaded) => {
    if (loaded && window.snap && typeof window.snap.pay === "function") {
      window.snap.pay(input.order.snapToken ?? "", {
        onSuccess: () => input.onSettled(input.order.orderId),
        onPending: () => input.onSettled(input.order.orderId),
        onError: () => input.onSettled(input.order.orderId),
        onClose: () => input.onSettled(input.order.orderId),
      });
      return;
    }
    if (input.order.redirectUrl) {
      input.onFallbackRedirect(input.order.redirectUrl);
      return;
    }
    input.onUnavailable("Could not open Midtrans Snap checkout modal.");
  });
}
