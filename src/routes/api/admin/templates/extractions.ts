import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleListEligibleExtractionsRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/extractions")({
  server: {
    handlers: {
      GET: ({ request }) => handleListEligibleExtractionsRequest(request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
