import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleAdminUploadRequest } from "~/features/templates/services/admin-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/$templateId/artifacts")({
  server: {
    handlers: {
      POST: ({ params, request }) =>
        handleAdminUploadRequest(params.templateId, request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
