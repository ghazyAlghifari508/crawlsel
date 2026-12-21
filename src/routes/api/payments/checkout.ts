import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { resolveMidtransConfig } from "~/features/payments/config";
import { createPlanCheckout } from "~/features/payments/services/checkout";
import { createMidtransClient } from "~/features/payments/services/midtrans-api";
import { checkoutRequestSchema, PaymentError } from "~/features/payments/types";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
  readJsonBody,
} from "~/features/scrape/services/http/errors";
import { requireRequestUser } from "~/features/scrape/services/server/session";

export const Route = createFileRoute("/api/payments/checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const user = await requireRequestUser();
          const raw = await readJsonBody(request, 8 * 1024);
          const headerKey = request.headers.get("Idempotency-Key")?.trim();
          const parsed = checkoutRequestSchema.safeParse(raw);
          if (!parsed.success) {
            throw new PaymentError(
              "INVALID_CHECKOUT_REQUEST",
              400,
              parsed.error.issues[0]?.message ?? "Invalid checkout request.",
            );
          }
          const idempotencyKey = parsed.data.idempotencyKey ?? headerKey;
          if (
            idempotencyKey !== undefined &&
            (idempotencyKey.length < 16 || idempotencyKey.length > 100)
          ) {
            throw new PaymentError(
              "INVALID_IDEMPOTENCY_KEY",
              400,
              "Idempotency-Key must be between 16 and 100 characters.",
            );
          }

          const env = getServerEnv();
          const midtransConfig = resolveMidtransConfig(env);
          const result = await createPlanCheckout({
            db: getDb(),
            userId: user.id,
            targetPlan: parsed.data.targetPlan,
            ...(idempotencyKey ? { idempotencyKey } : {}),
            midtransConfig,
            midtransClient: createMidtransClient(midtransConfig),
            baseUrl: env.BETTER_AUTH_URL,
          });

          return apiJsonResponse(result, result.reused ? 200 : 201);
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
