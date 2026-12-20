import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
  readJsonBody,
} from "~/features/scrape/services/http/errors";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import { submitScrapeJob } from "~/features/scrape/services/workspace/submit";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";

export const Route = createFileRoute("/api/scrape/")({
  server: {
    handlers: {
      // Submits an extraction. Ownership comes only from the verified session;
      // the body is validated against the Phase 02 request schemas.
      POST: async ({ request }) => {
        try {
          const user = await requireRequestUser();
          const body = await readJsonBody(request, SCRAPE_LIMITS.requestBytes);
          const idempotencyKey = request.headers.get("Idempotency-Key") ?? undefined;
          const submitted = await submitScrapeJob({
            db: getDb(),
            registry: createProductionHandlerRegistry(),
            userId: user.id,
            body,
            ...(idempotencyKey ? { idempotencyKey } : {}),
          });
          return apiJsonResponse({ scrape: submitted }, 201);
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
