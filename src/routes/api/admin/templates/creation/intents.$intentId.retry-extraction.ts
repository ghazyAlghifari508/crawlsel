import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleRetryExtractionIntentRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute(
  "/api/admin/templates/creation/intents/$intentId/retry-extraction",
)({
  server: {
    handlers: {
      POST: ({ params }) =>
        handleRetryExtractionIntentRequest(params.intentId, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
