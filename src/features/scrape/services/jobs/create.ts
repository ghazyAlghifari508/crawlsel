import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type InsertScrapeRow,
  type ScrapeMetadata,
  type ScrapeRow,
  scrapes,
  users,
} from "~/db/schema";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { parseScrapeRequest } from "~/features/scrape/types/request";
import { ACTIVE_SCRAPE_STATUSES, scrapeProgressForStatus } from "~/features/scrape/types/status";
import { ExtractionError } from "~/lib/errors";
import { checkRateLimit } from "~/lib/rate-limit";

export interface CreateScrapeJobInput {
  userId: string;
  request: unknown;
  idempotencyKey?: string;
}

function validateIdempotencyKey(key: string | undefined): string | undefined {
  if (key === undefined) {
    return undefined;
  }
  const trimmed = key.trim();
  if (trimmed.length < 16 || trimmed.length > 100) {
    throw new ExtractionError(
      "INVALID_REQUEST",
      "Idempotency-Key must be between 16 and 100 characters.",
    );
  }
  return trimmed;
}

export async function createScrapeJob(
  db: Database,
  input: CreateScrapeJobInput,
): Promise<ScrapeRow> {
  const validated = parseScrapeRequest(input.request);
  const idempotencyKey = validateIdempotencyKey(input.idempotencyKey);
  const domain = new URL(validated.url).hostname.toLowerCase();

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

    if (idempotencyKey) {
      const [replay] = await tx
        .select()
        .from(scrapes)
        .where(
          and(
            eq(scrapes.userId, input.userId),
            sql`${scrapes.metadata}->>'idempotencyKey' = ${idempotencyKey}`,
          ),
        )
        .limit(1);
      if (replay) {
        if (replay.deletedAt) {
          throw new ExtractionError("INVALID_REQUEST", "Scrape not found.");
        }
        if (!isDeepStrictEqual(replay.request, validated)) {
          throw new ExtractionError(
            "INVALID_REQUEST",
            "Idempotency key was already used with different parameters.",
          );
        }
        return replay;
      }
    }

    const rateLimit = await checkRateLimit(tx, input.userId, "api_call");
    if (!rateLimit.allowed) {
      throw new ExtractionError("RATE_LIMITED");
    }

    const active = await tx
      .select()
      .from(scrapes)
      .where(
        and(
          eq(scrapes.userId, input.userId),
          isNull(scrapes.deletedAt),
          inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES]),
        ),
      );
    const existing = active.find(
      (row) =>
        row.sourceUrl === validated.url &&
        row.mode === validated.mode &&
        isDeepStrictEqual(row.request, validated),
    );
    if (existing) {
      return existing;
    }
    if (active.length >= SCRAPE_LIMITS.maxActiveJobs) {
      throw new ExtractionError("QUEUE_CAPACITY");
    }

    const now = new Date();
    const metadata: ScrapeMetadata = {
      mode: validated.mode,
      stage: "queued",
      progress: scrapeProgressForStatus("queued", validated.mode),
      stageStartedAt: now.toISOString(),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };
    const [pending] = await tx
      .insert(scrapes)
      .values({
        userId: input.userId,
        sourceUrl: validated.url,
        domain,
        mode: validated.mode,
        request: validated,
        status: "queued",
        metadata,
      } satisfies InsertScrapeRow)
      .returning();
    if (!pending) {
      throw new ExtractionError("STORAGE_FAILED");
    }
    return pending;
  });
}
