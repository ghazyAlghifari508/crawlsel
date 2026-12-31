import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleMediaRequest } from "~/features/templates/services/http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/templates/$slug/favicon")({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleMediaRequest(params.slug, "favicon", request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
