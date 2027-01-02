import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleTemplatePreviewRequest } from "~/features/templates/services/html-preview-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/templates/$slug/preview")({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleTemplatePreviewRequest(params.slug, request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
