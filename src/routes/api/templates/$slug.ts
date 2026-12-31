import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleDetailRequest } from "~/features/templates/services/http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/templates/$slug")({
  server: {
    handlers: {
      // Authenticated detail, including the original source.
      GET: ({ params }) => handleDetailRequest(params.slug, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
