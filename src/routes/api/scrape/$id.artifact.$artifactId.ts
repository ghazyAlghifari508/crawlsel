import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { handleArtifactRequest } from "~/features/scrape/services/read/artifact-http";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

export const Route = createFileRoute("/api/scrape/$id/artifact/$artifactId")({
  server: {
    handlers: {
      // Owner-scoped artifact delivery. Source HTML is always a download;
      // screenshots stream inline unless `?download=1` asks for an attachment.
      GET: async ({ params, request }) => {
        const store = createArtifactStore(resolveArtifactStoreConfig(getServerEnv()));
        return handleArtifactRequest(params, request, {
          requireUser: requireRequestUser,
          db: getDb(),
          store,
        });
      },
      ANY: () => methodNotAllowedResponse("GET, HEAD"),
    },
  },
});
