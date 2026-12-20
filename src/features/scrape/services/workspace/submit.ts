import type { Database } from "~/db/index.server";
import { createScrapeJob } from "~/features/scrape/services/jobs/create";
import type { ExtractionHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { assertModeAvailable } from "~/features/scrape/services/workspace/mode-availability";
import { parseScrapeRequest } from "~/features/scrape/types/request";
import type { ScrapeMode } from "~/features/scrape/types/status";

export interface SubmitScrapeInput {
  db: Database;
  registry: ExtractionHandlerRegistry;
  userId: string;
  body: unknown;
  idempotencyKey?: string;
}

export interface SubmittedScrape {
  id: string;
  sourceUrl: string;
  mode: ScrapeMode;
  status: string;
}

/**
 * The one submission boundary: request validation, mode availability against
 * real production handlers, then the Phase 02 job service (idempotency,
 * duplicate-active deduplication, rate limit, active-job cap). Ownership comes
 * only from the verified session id passed by the route.
 */
export async function submitScrapeJob(input: SubmitScrapeInput): Promise<SubmittedScrape> {
  const request = parseScrapeRequest(input.body);
  assertModeAvailable(input.registry, request.mode);
  const row = await createScrapeJob(input.db, {
    userId: input.userId,
    request,
    ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
  });
  return {
    id: row.id,
    sourceUrl: row.sourceUrl,
    mode: row.mode,
    status: row.status,
  };
}
