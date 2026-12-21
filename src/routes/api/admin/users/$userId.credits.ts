import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { requireAdminUser } from "~/features/admin/auth.server";
import {
  adminCreditAdjustmentSchema,
  applyAdminCreditAdjustment,
} from "~/features/billing/services/admin-adjustments";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
  readJsonBody,
} from "~/features/scrape/services/http/errors";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import { ExtractionError } from "~/lib/errors";

export const Route = createFileRoute("/api/admin/users/$userId/credits")({
  server: {
    handlers: {
      POST: async ({ params, request }) => {
        try {
          const session = await requireRequestUser();
          const env = getServerEnv();
          const db = getDb();
          await requireAdminUser(db, session, env);

          const raw = await readJsonBody(request, 8 * 1024);
          const parsed = adminCreditAdjustmentSchema.safeParse(raw);
          if (!parsed.success) {
            throw new ExtractionError(
              "INVALID_REQUEST",
              parsed.error.issues[0]?.message ?? "Invalid credit adjustment payload.",
            );
          }

          const result = await applyAdminCreditAdjustment({
            db,
            env,
            adminUserId: session.id,
            adminEmail: session.email,
            targetUserId: params.userId,
            delta: parsed.data.delta,
            reason: parsed.data.reason,
            idempotencyKey: parsed.data.idempotencyKey,
          });
          return apiJsonResponse(result);
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
