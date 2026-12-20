import { createFileRoute } from "@tanstack/react-router";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { apiErrorResponse } from "~/features/scrape/services/http/errors";
import { readOwnedArtifact } from "~/features/scrape/services/read/artifact";
import { requireRequestUser } from "~/features/scrape/services/server/session";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

const INLINE_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
  "image/x-icon",
]);

export const Route = createFileRoute("/api/scrape/$id/artifact/$artifactId")({
  server: {
    handlers: {
      // Owner-scoped artifact streaming. Bytes are served only after both the
      // scrape and the artifact row are proven to belong to the caller.
      GET: async ({ params }) => {
        try {
          const user = await requireRequestUser();
          const store = createArtifactStore(resolveArtifactStoreConfig(getServerEnv()));
          const download = await readOwnedArtifact(getDb(), store, {
            artifactId: params.artifactId,
            scrapeId: params.id,
            userId: user.id,
          });
          const inline = INLINE_CONTENT_TYPES.has(download.contentType);
          const headers: Record<string, string> = {
            "Content-Type": download.contentType,
            "Content-Length": String(download.body.byteLength),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${download.filename}"`,
            ...(inline
              ? {
                  "Content-Security-Policy":
                    "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
                }
              : {}),
          };
          return new Response(new Blob([new Uint8Array(download.body)]), { status: 200, headers });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
    },
  },
});
