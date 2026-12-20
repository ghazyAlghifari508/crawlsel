import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import { retryDesignSynthesis } from "~/features/scrape/services/design/enrichment-retry";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
} from "~/features/scrape/services/http/errors";
import { requireRequestUser } from "~/features/scrape/services/server/session";

export const Route = createFileRoute("/api/scrape/$id/enrich")({
  server: {
    handlers: {
      // AI-only enrichment retry from stored validated evidence. Owner scope,
      // retry limits and cross-process single-flight live in the service.
      POST: async ({ params, request }) => {
        try {
          const user = await requireRequestUser();
          const result = await retryDesignSynthesis(getDb(), {
            scrapeId: params.id,
            userId: user.id,
            signal: request.signal,
          });
          return apiJsonResponse({
            ok: true,
            status: result.status,
            document: result.document
              ? {
                  id: result.document.id,
                  version: result.document.version,
                  modelVersion: result.document.modelVersion,
                  createdAt: result.document.createdAt.toISOString(),
                }
              : null,
          });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
