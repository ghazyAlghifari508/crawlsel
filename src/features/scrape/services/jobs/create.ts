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
import { estimateExtractionCredits, getPlanDefinition } from "~/features/billing/catalog";
import { reserveScrapeCreditsInTx } from "~/features/billing/services/ledger";
import {
  availableCreditsOf,
  reconcileUserBillingPeriodsInTx,
} from "~/features/billing/services/periods";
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

    const now = new Date();
    const rateLimit = await checkRateLimit(tx, input.userId, "api_call", now);
    if (!rateLimit.allowed) {
      throw new ExtractionError("RATE_LIMITED");
    }

    const { activePeriod } = await reconcileUserBillingPeriodsInTx(tx, input.userId, now);
    const planDef = getPlanDefinition(activePeriod.plan);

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
    if (validated.mode === "crawl" && validated.settings.maxPages > activePeriod.maxPagesPerCrawl) {
      throw new ExtractionError(
        "PLAN_ENTITLEMENT_EXCEEDED",
        `Your ${planDef.name} plan allows up to ${activePeriod.maxPagesPerCrawl} pages per crawl (requested ${validated.settings.maxPages}).`,
        {
          limit: activePeriod.maxPagesPerCrawl,
          requested: validated.settings.maxPages,
          plan: planDef.name,
        },
      );
    }

    if (active.length >= activePeriod.concurrentJobsLimit) {
      throw new ExtractionError(
        "QUEUE_CAPACITY",
        `Active job limit reached (${active.length}/${activePeriod.concurrentJobsLimit} concurrent jobs on ${planDef.name}). Wait for an extraction to finish.`,
        {
          limit: activePeriod.concurrentJobsLimit,
          requested: active.length + 1,
          plan: planDef.name,
        },
      );
    }

    const estimate = estimateExtractionCredits(
      validated.mode === "crawl"
        ? { mode: "crawl", maxPages: validated.settings.maxPages }
        : { mode: validated.mode },
    );
    const requiredCredits = estimate.reservedCredits;
    const availableCredits = availableCreditsOf(activePeriod);
    if (availableCredits < requiredCredits) {
      throw new ExtractionError(
        "INSUFFICIENT_CREDITS",
        `Insufficient credits: this extraction requires ${requiredCredits} credits, but ${availableCredits} are available on ${planDef.name}.`,
        {
          requiredCredits,
          availableCredits,
          plan: planDef.name,
        },
      );
    }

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

    await reserveScrapeCreditsInTx(tx, {
      userId: input.userId,
      period: activePeriod,
      scrapeId: pending.id,
      mode: validated.mode,
      requiredCredits,
      idempotencyKey: `scrape:${pending.id}:initial`,
      reason: `${planDef.name} ${validated.mode} extraction reservation`,
      now,
    });

    return pending;
  });
}
