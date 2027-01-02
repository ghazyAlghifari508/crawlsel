import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleGetCreationIntentRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/creation/intents/$intentId")({
  server: {
    handlers: {
      GET: ({ params }) => handleGetCreationIntentRequest(params.intentId, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
