import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleCatalogRequest } from "~/features/templates/services/http";

export const Route = createFileRoute("/api/templates/")({
  server: {
    handlers: {
      // Public catalog of published templates; needs no session.
      GET: ({ request }) => handleCatalogRequest(request, getDb()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
