import { apiErrorResponse } from "~/features/scrape/services/http/errors";
import { AuthenticationError, ExtractionError } from "~/lib/errors";

/** Maps crawl read failures without revealing foreign or missing scrape ids. */
export function crawlReadErrorResponse(error: unknown): Response {
  if (error instanceof AuthenticationError) return apiErrorResponse(error);
  if (error instanceof ExtractionError && error.code === "INVALID_REQUEST") {
    return Response.json(
      { error: "Extraction or page not found.", code: "INVALID_REQUEST" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  return apiErrorResponse(error);
}
