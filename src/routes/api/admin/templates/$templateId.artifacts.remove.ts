import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleAdminRemoveArtifactRequest } from "~/features/templates/services/admin-http";
import { templateRequestDeps } from "~/features/templates/services/request.server";

export const Route = createFileRoute("/api/admin/templates/$templateId/artifacts/remove")({
  server: {
    handlers: {
      POST: ({ params, request }) =>
        handleAdminRemoveArtifactRequest(params.templateId, request, templateRequestDeps()),
      ANY: () => methodNotAllowedResponse("POST"),
    },
  },
});
