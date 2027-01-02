import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handlePreviewEligibleExtractionRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/extractions/$scrapeId")({
  server: {
    handlers: {
      GET: ({ params }) =>
        handlePreviewEligibleExtractionRequest(params.scrapeId, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
