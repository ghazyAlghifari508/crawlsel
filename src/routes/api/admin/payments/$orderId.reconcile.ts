import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { requireAdminUser } from "~/features/admin/auth.server";
import { adminReconcilePaymentOrder } from "~/features/admin/services/operations";
import { resolveMidtransConfig } from "~/features/payments/config";
import { createMidtransClient } from "~/features/payments/services/midtrans-api";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
  readJsonBody,
} from "~/features/scrape/services/http/errors";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import { ExtractionError } from "~/lib/errors";

const adminReconcileBodySchema = z.object({
  action: z.enum(["sync_provider", "resolve_review"]),
  reason: z.string().trim().min(4, "Reason must be at least 4 characters.").max(240),
});

export const Route = createFileRoute("/api/admin/payments/$orderId/reconcile")({
  server: {
    handlers: {
      POST: async ({ params, request }) => {
        try {
          const session = await requireRequestUser();
          const env = getServerEnv();
          const db = getDb();
          await requireAdminUser(db, session, env);

          const raw = await readJsonBody(request, 8 * 1024);
          const parsed = adminReconcileBodySchema.safeParse(raw);
          if (!parsed.success) {
            throw new ExtractionError(
              "INVALID_REQUEST",
              parsed.error.issues[0]?.message ?? "Invalid reconciliation request.",
            );
          }

          const midtransConfig = resolveMidtransConfig(env);
          const order = await adminReconcilePaymentOrder({
            db,
            adminUserId: session.id,
            adminEmail: session.email,
            orderId: params.orderId,
            action: parsed.data.action,
            reason: parsed.data.reason,
            midtransConfig,
            midtransClient: createMidtransClient(midtransConfig),
          });
          return apiJsonResponse({ order });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
