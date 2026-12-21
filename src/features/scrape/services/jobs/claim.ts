import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { type ScrapeMetadata, scrapes } from "~/db/schema";
import { settleScrapeCreditsInTx } from "~/features/billing/services/ledger";
import { errorSourceForCode, extractionFailureReasonForCode } from "~/lib/errors";
import {
  claimableScrapeFilter,
  resolveFailedAtStage,
  SCRAPE_JOB_LEASE_MS,
  SCRAPE_JOB_MAX_ATTEMPTS,
  type ScrapeJobClaim,
  scrapeClaimPredicate,
} from "./lease";

export interface ClaimScrapeJobOptions {
  now?: Date;
  leaseMs?: number;
  maxAttempts?: number;
}

/**
 * Atomically claims the oldest eligible job with `FOR UPDATE SKIP LOCKED`.
 * Expired leases are claimable again (interrupted-worker recovery); when the
 * attempt budget is exhausted the job is failed honestly instead of looping.
 */
export async function claimScrapeJob(
  db: Database,
  options: ClaimScrapeJobOptions = {},
): Promise<ScrapeJobClaim | null> {
  const now = options.now ?? new Date();
  const leaseMs = options.leaseMs ?? SCRAPE_JOB_LEASE_MS;
  const maxAttempts = options.maxAttempts ?? SCRAPE_JOB_MAX_ATTEMPTS;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(scrapes)
      .where(claimableScrapeFilter(now))
      .orderBy(asc(scrapes.createdAt), asc(scrapes.id))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!row) {
      return null;
    }
    if (row.jobAttempts >= maxAttempts) {
      const metadata: ScrapeMetadata = {
        ...row.metadata,
        mode: row.mode,
        stage: "failed",
        progress: 0,
        stageStartedAt: now.toISOString(),
        errorMessage: "Processing did not finish because the worker stopped repeatedly.",
        errorDetail: "WORKER_INTERRUPTED",
        errorSource: errorSourceForCode("WORKER_INTERRUPTED"),
        failureReason: extractionFailureReasonForCode("WORKER_INTERRUPTED"),
        failedAtStage: resolveFailedAtStage(row.metadata.stage),
      };
      await tx
        .update(scrapes)
        .set({
          status: "failed",
          jobToken: null,
          leaseExpiresAt: null,
          metadata,
          updatedAt: now,
        })
        .where(and(eq(scrapes.id, row.id), eq(scrapes.userId, row.userId)));
      await settleScrapeCreditsInTx(tx, {
        scrapeId: row.id,
        userId: row.userId,
        mode: row.mode,
        outcome: "failed",
        reason: "Released reservation after worker attempt budget exhausted (WORKER_INTERRUPTED)",
        now,
      });
      return null;
    }

    const token = crypto.randomUUID();
    const metadata: ScrapeMetadata = {
      ...row.metadata,
      mode: row.mode,
      workerHeartbeatAt: now.toISOString(),
    };
    await tx
      .update(scrapes)
      .set({
        jobToken: token,
        leaseExpiresAt: new Date(now.getTime() + leaseMs),
        jobAttempts: sql`${scrapes.jobAttempts} + 1`,
        metadata,
        updatedAt: now,
      })
      .where(and(eq(scrapes.id, row.id), eq(scrapes.userId, row.userId)));
    return { id: row.id, userId: row.userId, token };
  });
}

export async function releaseScrapeClaim(db: Database, claim: ScrapeJobClaim): Promise<boolean> {
  const rows = await db
    .update(scrapes)
    .set({ jobToken: null, leaseExpiresAt: null, updatedAt: new Date() })
    .where(
      and(
        eq(scrapes.id, claim.id),
        eq(scrapes.userId, claim.userId),
        eq(scrapes.jobToken, claim.token),
      ),
    )
    .returning({ id: scrapes.id });
  return rows.length === 1;
}

export async function renewScrapeClaim(
  db: Database,
  claim: ScrapeJobClaim,
  options: { now?: Date; leaseMs?: number } = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  const leaseMs = options.leaseMs ?? SCRAPE_JOB_LEASE_MS;
  const heartbeat = JSON.stringify({ workerHeartbeatAt: now.toISOString() });
  const rows = await db
    .update(scrapes)
    .set({
      leaseExpiresAt: new Date(now.getTime() + leaseMs),
      metadata: sql`coalesce(${scrapes.metadata}, '{}'::jsonb) || ${heartbeat}::jsonb`,
      updatedAt: now,
    })
    .where(scrapeClaimPredicate(claim, now))
    .returning({ id: scrapes.id });
  return rows.length === 1;
}
