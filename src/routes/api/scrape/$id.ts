import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import {
  apiErrorResponse,
  apiJsonResponse,
  methodNotAllowedResponse,
} from "~/features/scrape/services/http/errors";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import { requireRequestUser } from "~/features/scrape/services/server/session";

export const Route = createFileRoute("/api/scrape/$id")({
  server: {
    handlers: {
      // Owner-scoped job detail used by the progress polling loop. A foreign id
      // is indistinguishable from a missing one.
      GET: async ({ params }) => {
        try {
          const user = await requireRequestUser();
          const detail = await readScrapeDetail(getDb(), {
            scrapeId: params.id,
            userId: user.id,
          });
          return apiJsonResponse({ scrape: detail });
        } catch (error) {
          return apiErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("GET, HEAD"),
    },
  },
});
