import { z } from "zod";
import { SCRAPE_MODES } from "./status";

/**
 * The submission envelope the browser sends and the server returns. The URL
 * and settings themselves are validated by the Phase 02 request schemas; this
 * only describes the transport shape.
 */
const submittedScrapeSchema = z.object({
  id: z.string(),
  sourceUrl: z.string(),
  mode: z.enum(SCRAPE_MODES),
  status: z.string(),
});

export const scrapeSubmissionResponseSchema = z.object({ scrape: submittedScrapeSchema });
