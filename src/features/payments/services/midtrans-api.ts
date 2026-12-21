import { createHash, timingSafeEqual } from "node:crypto";
import type { MidtransConfig } from "~/features/payments/config";
import {
  type MidtransCreateTransactionResponse,
  type MidtransStatusResponse,
  midtransCreateTransactionResponseSchema,
  midtransStatusResponseSchema,
  PaymentError,
} from "~/features/payments/types";

export interface CreateSnapTransactionInput {
  orderId: string;
  grossAmountIdr: number;
  itemId: string;
  itemName: string;
  customerName: string;
  customerEmail: string;
  finishCallbackUrl?: string;
  idempotencyKey?: string;
}

export type MidtransTransactionLookupResult =
  { kind: "not_started" } | { kind: "found"; status: MidtransStatusResponse };

export interface MidtransClient {
  createSnapTransaction(
    input: CreateSnapTransactionInput,
  ): Promise<MidtransCreateTransactionResponse>;
  getTransactionStatus(orderId: string): Promise<MidtransTransactionLookupResult>;
}

/**
 * Official Midtrans HTTP webhook signature formula:
 * SHA-512(order_id + status_code + gross_amount + serverKey)
 * Must use the exact raw `gross_amount` string from the provider payload.
 */
export function computeMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmountRaw: string;
  serverKey: string;
}): string {
  return createHash("sha512")
    .update(`${input.orderId}${input.statusCode}${input.grossAmountRaw}${input.serverKey}`)
    .digest("hex");
}

export function verifyMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmountRaw: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  if (!input.serverKey || !/^[0-9a-f]{128}$/i.test(input.signatureKey)) {
    return false;
  }
  const expected = computeMidtransSignature(input).toLowerCase();
  const provided = input.signatureKey.toLowerCase();
  return timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(provided, "utf8"));
}

function basicAuthHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

export function createMidtransClient(
  config: MidtransConfig,
  fetchImpl: typeof fetch = fetch,
): MidtransClient {
  return {
    async createSnapTransaction(input) {
      if (!config.configured) {
        throw new PaymentError("PAYMENT_UNAVAILABLE", 503, "Midtrans checkout is not configured.");
      }
      let response: Response;
      try {
        response = await fetchImpl(`${config.snapBaseUrl}/snap/v1/transactions`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: basicAuthHeader(config.serverKey),
            ...(input.idempotencyKey ? { "X-Idempotency-Key": input.idempotencyKey } : {}),
          },
          body: JSON.stringify({
            transaction_details: {
              order_id: input.orderId,
              gross_amount: Math.trunc(input.grossAmountIdr),
            },
            item_details: [
              {
                id: input.itemId,
                price: Math.trunc(input.grossAmountIdr),
                quantity: 1,
                name: input.itemName.slice(0, 50),
              },
            ],
            credit_card: {
              secure: true,
            },
            customer_details: {
              first_name: input.customerName.slice(0, 100) || "Customer",
              email: input.customerEmail,
            },
            expiry: {
              unit: "hours",
              duration: 24,
            },
            ...(input.finishCallbackUrl ? { callbacks: { finish: input.finishCallbackUrl } } : {}),
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        throw new PaymentError(
          "PAYMENT_PROVIDER_UNREACHABLE",
          502,
          "Could not reach Midtrans checkout service. Try again.",
        );
      }

      if (!response.ok) {
        throw new PaymentError(
          "PAYMENT_PROVIDER_ERROR",
          502,
          `Midtrans rejected the checkout request (HTTP ${response.status}).`,
        );
      }

      const raw = (await response.json().catch(() => null)) as unknown;
      const parsed = midtransCreateTransactionResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new PaymentError(
          "PAYMENT_PROVIDER_INVALID",
          502,
          "Midtrans returned an invalid Snap response.",
        );
      }
      return parsed.data;
    },

    async getTransactionStatus(orderId) {
      if (!config.configured) {
        throw new PaymentError("PAYMENT_UNAVAILABLE", 503, "Midtrans checkout is not configured.");
      }
      let response: Response;
      try {
        response = await fetchImpl(
          `${config.coreApiBaseUrl}/v2/${encodeURIComponent(orderId)}/status`,
          {
            method: "GET",
            headers: {
              Accept: "application/json",
              Authorization: basicAuthHeader(config.serverKey),
            },
            signal: AbortSignal.timeout(12_000),
          },
        );
      } catch {
        throw new PaymentError(
          "PAYMENT_PROVIDER_UNREACHABLE",
          502,
          "Could not verify payment status with Midtrans.",
        );
      }

      if (response.status === 404) {
        return { kind: "not_started" };
      }
      if (!response.ok) {
        throw new PaymentError(
          "PAYMENT_PROVIDER_ERROR",
          502,
          `Midtrans status verification failed (HTTP ${response.status}).`,
        );
      }

      const raw = (await response.json().catch(() => null)) as unknown;
      if (
        typeof raw === "object" &&
        raw !== null &&
        "status_code" in raw &&
        raw.status_code === "404"
      ) {
        return { kind: "not_started" };
      }

      const parsed = midtransStatusResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new PaymentError(
          "PAYMENT_PROVIDER_INVALID",
          502,
          "Midtrans returned an unexpected transaction status payload.",
        );
      }
      return { kind: "found", status: parsed.data };
    },
  };
}
