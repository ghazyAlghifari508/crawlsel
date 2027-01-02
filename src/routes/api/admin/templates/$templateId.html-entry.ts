import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleAdminHtmlEntryRequest } from "~/features/templates/services/admin-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/$templateId/html-entry")({
  server: {
    handlers: {
      POST: ({ params, request }) =>
        handleAdminHtmlEntryRequest(params.templateId, request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
