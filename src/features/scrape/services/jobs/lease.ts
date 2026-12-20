import type { SQL } from "drizzle-orm";
import { and, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { scrapes } from "~/db/schema";
import {
  ACTIVE_SCRAPE_STATUSES,
  isActiveScrapeStatus,
  type ScrapeStatus,
} from "~/features/scrape/types/status";

export const SCRAPE_JOB_LEASE_MS = 60_000;
export const SCRAPE_JOB_HEARTBEAT_MS = 15_000;
export const SCRAPE_WORKER_POLL_MS = 2_000;
export const SCRAPE_JOB_MAX_ATTEMPTS = 3;

export interface ScrapeJobClaim {
  id: string;
  userId: string;
  token: string;
}

export function isScrapeJobEligible(
  status: string,
  leaseExpiresAt: Date | null,
  now: Date,
): boolean {
  return isActiveScrapeStatus(status) && (!leaseExpiresAt || leaseExpiresAt <= now);
}

export function isScrapeClaimCurrent(
  row: { jobToken: string | null; leaseExpiresAt: Date | null },
  token: string,
  now: Date,
): boolean {
  return row.jobToken === token && row.leaseExpiresAt !== null && row.leaseExpiresAt > now;
}

const TERMINAL_STAGES: ReadonlyArray<string> = ["completed", "failed"];

export function resolveFailedAtStage(stage: ScrapeStatus | undefined): ScrapeStatus {
  if (stage && !TERMINAL_STAGES.includes(stage)) {
    return stage;
  }
  return "queued";
}

export function claimableScrapeFilter(now: Date): SQL {
  return and(
    isNull(scrapes.deletedAt),
    inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES]),
    or(isNull(scrapes.leaseExpiresAt), lte(scrapes.leaseExpiresAt, now)),
  ) as SQL;
}

export function scrapeClaimPredicate(claim: ScrapeJobClaim, now: Date = new Date()): SQL {
  return and(
    eq(scrapes.id, claim.id),
    eq(scrapes.userId, claim.userId),
    isNull(scrapes.deletedAt),
    inArray(scrapes.status, [...ACTIVE_SCRAPE_STATUSES]),
    eq(scrapes.jobToken, claim.token),
    gt(scrapes.leaseExpiresAt, now),
  ) as SQL;
}
