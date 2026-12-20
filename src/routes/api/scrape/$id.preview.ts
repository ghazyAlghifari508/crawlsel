import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { handlePreviewRequest } from "~/features/scrape/services/html/preview-http";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

export const Route = createFileRoute("/api/scrape/$id/preview")({
  server: {
    handlers: {
      // Owner-scoped sanitized preview document for one completed HTML scrape.
      GET: async ({ params }) => {
        const store = createArtifactStore(resolveArtifactStoreConfig(getServerEnv()));
        return handlePreviewRequest(params, {
          requireUser: requireRequestUser,
          db: getDb(),
          store,
        });
      },
      ANY: () => methodNotAllowedResponse("GET, HEAD"),
    },
  },
});
