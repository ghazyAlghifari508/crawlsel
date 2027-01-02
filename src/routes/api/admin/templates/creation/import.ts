import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleImportFromExtractionRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/creation/import")({
  server: {
    handlers: {
      POST: ({ request }) => handleImportFromExtractionRequest(request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
