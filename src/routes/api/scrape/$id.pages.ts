import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import { crawlReadErrorResponse } from "~/features/scrape/services/crawl/read-http";
import { apiJsonResponse, methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { readCrawlPages } from "~/features/scrape/services/read/crawl";
import { requireRequestUser } from "~/features/scrape/services/server/session";

export const Route = createFileRoute("/api/scrape/$id/pages")({
  server: {
    handlers: {
      // Owner-scoped complete crawl pages for explicit blueprint export.
      GET: async ({ params }) => {
        try {
          const user = await requireRequestUser();
          const pages = await readCrawlPages(getDb(), {
            scrapeId: params.id,
            userId: user.id,
          });
          return apiJsonResponse({ pages });
        } catch (error) {
          return crawlReadErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("GET, HEAD"),
    },
  },
});
