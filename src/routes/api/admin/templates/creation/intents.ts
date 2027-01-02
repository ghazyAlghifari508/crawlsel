import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleListActiveCreationsRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/creation/intents")({
  server: {
    handlers: {
      GET: () => handleListActiveCreationsRequest(templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
