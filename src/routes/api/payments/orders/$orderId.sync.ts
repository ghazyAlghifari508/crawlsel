import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { readBillingAccountSummary } from "~/features/billing/services/subscriptions";
import { resolveMidtransConfig } from "~/features/payments/config";
import { createMidtransClient } from "~/features/payments/services/midtrans-api";
import { syncPaymentOrderStatus } from "~/features/payments/services/reconcile";
import { PaymentError } from "~/features/payments/types";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
} from "~/features/scrape/services/http/errors";
import { requireRequestUser } from "~/features/scrape/services/server/session";

export const Route = createFileRoute("/api/payments/orders/$orderId/sync")({
  server: {
    handlers: {
      POST: async ({ params }) => {
        try {
          const user = await requireRequestUser();
          const orderId = params.orderId.trim();
          if (!orderId || orderId.length > 120) {
            throw new PaymentError("INVALID_ORDER_ID", 400, "Invalid payment order identifier.");
          }
          const env = getServerEnv();
          const midtransConfig = resolveMidtransConfig(env);
          const db = getDb();
          const order = await syncPaymentOrderStatus({
            db,
            orderId,
            userId: user.id,
            source: "status_sync",
            midtransConfig,
            midtransClient: createMidtransClient(midtransConfig),
          });
          const billing = await readBillingAccountSummary(db, user.id);
          return apiJsonResponse({ order, billing });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
