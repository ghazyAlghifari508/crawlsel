import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import {
  handleAdminCreateRequest,
  handleAdminListRequest,
} from "~/features/templates/services/admin-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/")({
  server: {
    handlers: {
      GET: ({ request }) => handleAdminListRequest(request, templateRequestDeps()),
      POST: ({ request }) => handleAdminCreateRequest(request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET, POST"),
    },
  },
});
