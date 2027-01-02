import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleGetTemplateCreationMetaRequest } from "~/features/templates/services/creation-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/creation/meta")({
  server: {
    handlers: {
      GET: () => handleGetTemplateCreationMetaRequest(templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("GET"),
    },
  },
});
