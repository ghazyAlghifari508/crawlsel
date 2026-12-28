import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import { requireRequestUser } from "~/features/auth/request.server";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
} from "~/features/scrape/services/http/errors";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";

export const Route = createFileRoute("/api/scrape/$id/retry")({
  server: {
    handlers: {
      // Requeues a failed job the caller owns. Eligibility, cooldown and queue
      // capacity are decided by the Phase 02 retry policy.
      POST: async ({ params }) => {
        try {
          const user = await requireRequestUser();
          const row = await retryScrapeJob(getDb(), { scrapeId: params.id, userId: user.id });
          return apiJsonResponse({
            scrape: { id: row.id, status: row.status, mode: row.mode },
          });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
