import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleDownloadRequest } from "~/features/templates/services/http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/templates/$slug/artifacts/$artifactId")({
  server: {
    handlers: {
      // Authenticated, attachment-only delivery of a template's own files.
      GET: ({ params, request }) =>
        handleDownloadRequest(params.slug, params.artifactId, request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
