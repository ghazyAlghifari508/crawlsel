import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleRetryIngestionIntentRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute(
  "/api/admin/templates/creation/intents/$intentId/retry-ingestion",
)({
  server: {
    handlers: {
      POST: ({ params }) =>
        handleRetryIngestionIntentRequest(params.intentId, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
