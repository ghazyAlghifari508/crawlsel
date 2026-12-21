import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { resolveMidtransConfig } from "~/features/payments/config";
import { applyProviderPaymentEvent } from "~/features/payments/services/events";
import { midtransWebhookPayloadSchema, PaymentError } from "~/features/payments/types";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
  readJsonBody,
} from "~/features/scrape/services/http/errors";

export const Route = createFileRoute("/api/payments/midtrans/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const raw = await readJsonBody(request, 64 * 1024);
          const parsed = midtransWebhookPayloadSchema.safeParse(raw);
          if (!parsed.success) {
            throw new PaymentError(
              "INVALID_WEBHOOK_PAYLOAD",
              400,
              "Invalid Midtrans webhook notification payload.",
            );
          }

          const env = getServerEnv();
          const midtransConfig = resolveMidtransConfig(env);
          const result = await applyProviderPaymentEvent(getDb(), {
            midtransConfig,
            event: {
              source: "webhook",
              orderId: parsed.data.order_id,
              statusCode: parsed.data.status_code,
              grossAmountRaw: parsed.data.gross_amount,
              transactionStatus: parsed.data.transaction_status,
              transactionId: parsed.data.transaction_id,
              paymentType: parsed.data.payment_type,
              fraudStatus: parsed.data.fraud_status,
              currency: parsed.data.currency,
              signatureKey: parsed.data.signature_key,
              settlementTime: parsed.data.settlement_time,
            },
          });

          if (result.outcome === "rejected") {
            return apiJsonResponse(
              { ok: false, outcome: result.outcome, reason: result.reason },
              400,
            );
          }

          return apiJsonResponse({
            ok: true,
            outcome: result.outcome,
            orderId: result.order.orderId,
          });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
