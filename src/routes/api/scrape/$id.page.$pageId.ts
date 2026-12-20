import { createFileRoute } from "@tanstack/react-router";
import { getDb } from "~/db/index.server";
import { crawlReadErrorResponse } from "~/features/scrape/services/crawl/read-http";
import { apiJsonResponse, methodNotAllowedResponse } from "~/features/scrape/services/http/errors";
import { readCrawlPage } from "~/features/scrape/services/read/crawl";
import { requireRequestUser } from "~/features/scrape/services/server/session";

export const Route = createFileRoute("/api/scrape/$id/page/$pageId")({
  server: {
    handlers: {
      // Owner-scoped page content loaded on demand by the Page Explorer.
      GET: async ({ params }) => {
        try {
          const user = await requireRequestUser();
          const page = await readCrawlPage(getDb(), {
            scrapeId: params.id,
            userId: user.id,
            pageId: params.pageId,
          });
          return apiJsonResponse({ page });
        } catch (error) {
          return crawlReadErrorResponse(error);
        }
      },
      ANY: () => methodNotAllowedResponse("GET, HEAD"),
    },
  },
});
