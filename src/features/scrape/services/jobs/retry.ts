import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type ScrapeMetadata, type ScrapeRow, scrapes, users } from "~/db/schema";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { ACTIVE_SCRAPE_STATUSES, scrapeProgressForStatus } from "~/features/scrape/types/status";
import {
  assertScrapeRetryAllowed,
  resolveScrapeRetryDecision,
} from "~/features/scrape/utils/retry-policy";
import { ExtractionError } from "~/lib/errors";
import { checkRateLimit } from "~/lib/rate-limit";

export interface RetryScrapeJobInput {
  scrapeId: string;
  userId: string;
  now?: Date;
}

/**
 * Explicit retry transaction: clears prior failure evidence, resets attempts,
 * token and lease, and requeues the same job row under the per-user lock.
 */
export async function retryScrapeJob(db: Database, input: RetryScrapeJobInput): Promise<ScrapeRow> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, input.userId))
      .for("update")
      .limit(1);
    if (!owner) {
      throw new ExtractionError("STORAGE_FAILED", "Owner account was not found.");
    }
    const [scrape] = await tx
      .select()
      .from(scrapes)
      .where(
        and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
        ),
      )
      .for("update")
      .limit(1);
    if (!scrape) {
      throw new ExtractionError("INVALID_REQUEST", "Scrape not found.");
    }
    const active = await tx
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(
        and(
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
          inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES]),
        ),
      );
    const decision = resolveScrapeRetryDecision({
      status: scrape.status,
      errorCode: scrape.metadata.errorDetail ?? null,
      retryAfterExpiresAt: scrape.metadata.retryAfterExpiresAt ?? null,
      activeJobs: active.length,
      maxActiveJobs: SCRAPE_LIMITS.maxActiveJobs,
      now: now.getTime(),
    });
    assertScrapeRetryAllowed(decision);

    const rateLimit = await checkRateLimit(tx, input.userId, "api_call", now);
    if (!rateLimit.allowed) {
      throw new ExtractionError("RATE_LIMITED");
    }

    const metadata: ScrapeMetadata = {
      ...scrape.metadata,
      mode: scrape.mode,
      stage: "queued",
      progress: scrapeProgressForStatus("queued", scrape.mode),
      stageStartedAt: now.toISOString(),
      activity: undefined,
      activityStartedAt: undefined,
      errorMessage: undefined,
      errorDetail: undefined,
      errorSource: undefined,
      failureReason: undefined,
      failedAtStage: undefined,
      retryAfterSeconds: undefined,
      retryAfterExpiresAt: undefined,
    };
    const [updated] = await tx
      .update(scrapes)
      .set({
        status: "queued",
        jobAttempts: 0,
        jobToken: null,
        leaseExpiresAt: null,
        metadata,
        updatedAt: now,
      })
      .where(
        and(
          eq(scrapes.id, input.scrapeId),
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
          eq(scrapes.status, "failed"),
        ),
      )
      .returning();
    if (!updated) {
      throw new ExtractionError("INVALID_REQUEST", "Scrape could not be requeued.");
    }
    return updated;
  });
}
