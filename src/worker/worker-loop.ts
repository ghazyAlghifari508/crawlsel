import { eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { scrapes } from "~/db/schema";
import type { BrowserLease } from "~/features/scrape/services/capture/provider";
import {
  claimScrapeJob,
  releaseScrapeClaim,
  renewScrapeClaim,
} from "~/features/scrape/services/jobs/claim";
import type { ExtractionHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import {
  SCRAPE_JOB_HEARTBEAT_MS,
  SCRAPE_JOB_LEASE_MS,
  SCRAPE_WORKER_POLL_MS,
  type ScrapeJobClaim,
} from "~/features/scrape/services/jobs/lease";
import { createScrapeJobUpdater } from "~/features/scrape/services/jobs/update";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { ExtractionError } from "~/lib/errors";
import type { Logger } from "~/lib/logger";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import { createBoundedPool } from "./pool";

type AcquireBrowser = () => Promise<BrowserLease>;

export interface WorkerLoopOptions {
  db: Database;
  registry: ExtractionHandlerRegistry;
  artifacts: ArtifactStore;
  acquireBrowser: AcquireBrowser;
  logger: Logger;
  signal: AbortSignal;
  concurrency?: number;
  jobTimeoutMs?: number;
  leaseMs?: number;
  heartbeatMs?: number;
  pollMs?: number;
  maxAttempts?: number;
  maintenanceIntervalMs?: number;
  onMaintenanceTick?: () => Promise<void>;
  /** Invoked after a claimed job commits a terminal state (`completed` or `failed`). */
  onJobSettled?: (jobId: string, status: "completed" | "failed") => Promise<void>;
}

interface WorkerLoopStats {
  completed: number;
  failed: number;
  leaseLost: number;
  timedOut: number;
}

export interface WorkerLoopHandle {
  done: Promise<WorkerLoopStats>;
  /** Aborts in-flight jobs and stops claiming; `done` then settles. */
  stop(): void;
}

const MAX_BACKOFF_MS = 30_000;

export function startWorkerLoop(options: WorkerLoopOptions): WorkerLoopHandle {
  const concurrency = options.concurrency ?? 1;
  const jobTimeoutMs = Math.min(options.jobTimeoutMs ?? 180_000, SCRAPE_LIMITS.jobTimeoutMs);
  const leaseMs = options.leaseMs ?? SCRAPE_JOB_LEASE_MS;
  const heartbeatMs = Math.min(options.heartbeatMs ?? SCRAPE_JOB_HEARTBEAT_MS, leaseMs / 2);
  const pollMs = options.pollMs ?? SCRAPE_WORKER_POLL_MS;
  const maintenanceIntervalMs = options.maintenanceIntervalMs ?? 60_000;
  let lastMaintenanceAt = 0;
  const logger = options.logger.child({ component: "worker-loop" });
  const pool = createBoundedPool(concurrency);
  const inFlight = new Set<AbortController>();
  const stopListeners = new Set<() => void>();
  const stats: WorkerLoopStats = { completed: 0, failed: 0, leaseLost: 0, timedOut: 0 };
  let stopping = options.signal.aborted;
  let idleDelay = pollMs;

  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    for (const controller of inFlight) controller.abort();
    for (const listener of stopListeners) listener();
  };
  options.signal.addEventListener("abort", stop, { once: true });

  const runJob = async (claim: ScrapeJobClaim): Promise<void> => {
    const controller = new AbortController();
    inFlight.add(controller);
    const [row] = await options.db.select().from(scrapes).where(eq(scrapes.id, claim.id)).limit(1);
    if (!row) {
      inFlight.delete(controller);
      stats.leaseLost += 1;
      return;
    }
    const updater = createScrapeJobUpdater(options.db, row, claim);
    const heartbeat = setInterval(() => {
      void renewScrapeClaim(options.db, claim, { leaseMs })
        .then((renewed) => {
          if (!renewed) controller.abort();
        })
        .catch((error: unknown) => {
          logger.warn("lease renewal failed", { error });
        });
    }, heartbeatMs);
    heartbeat.unref?.();
    const deadlineAt = Date.now() + jobTimeoutMs;
    const timeout = setTimeout(() => {
      controller.abort();
    }, jobTimeoutMs);
    timeout.unref?.();

    let browserLease: BrowserLease | null = null;
    const acquireBrowser: AcquireBrowser = async () => {
      const rawLease = await options.acquireBrowser();
      let released = false;
      const wrapped: BrowserLease = {
        provider: rawLease.provider,
        browser: rawLease.browser,
        release: async () => {
          if (released) return;
          released = true;
          if (browserLease === wrapped) browserLease = null;
          await rawLease.release();
        },
      };
      browserLease = wrapped;
      return wrapped;
    };

    try {
      const handler = options.registry.get(row.mode);
      if (!handler) {
        throw new ExtractionError("UNSUPPORTED_MODE");
      }
      await handler({
        db: options.db,
        scrape: row,
        claim,
        signal: controller.signal,
        updater,
        artifacts: options.artifacts,
        acquireBrowser,
        deadlineAt,
        log: (message, context) => logger.info(message, context),
      });
      const status = updater.status();
      if (status === "completed") {
        stats.completed += 1;
        await options.onJobSettled?.(claim.id, "completed").catch((error: unknown) => {
          logger.warn("post-job settlement hook failed", { jobId: claim.id, error });
        });
        return;
      }
      if (status === "failed") {
        stats.failed += 1;
        await options.onJobSettled?.(claim.id, "failed").catch((error: unknown) => {
          logger.warn("post-job settlement hook failed", { jobId: claim.id, error });
        });
        return;
      }
      throw new ExtractionError(
        "UNEXPECTED_ERROR",
        "The extraction handler returned without a final job state.",
      );
    } catch (error) {
      if (error instanceof ExtractionError && error.failureReason === "lease-lost") {
        stats.leaseLost += 1;
        logger.warn("job lease was lost before committing", { jobId: claim.id });
        return;
      }
      const timedOut = controller.signal.aborted;
      const code: ExtractionError["code"] =
        error instanceof ExtractionError && !timedOut
          ? error.code
          : timedOut
            ? "JOB_TIMEOUT"
            : "UNEXPECTED_ERROR";
      const failureOptions =
        error instanceof ExtractionError && !timedOut
          ? {
              ...(error.message ? { message: error.message } : {}),
              failureReason: error.failureReason,
              ...(error.retryAfterSeconds === undefined
                ? {}
                : { retryAfterSeconds: error.retryAfterSeconds }),
              ...(error.httpStatus === undefined ? {} : { httpStatus: error.httpStatus }),
              ...(error.finalUrl === undefined ? {} : { finalUrl: error.finalUrl }),
            }
          : {};
      const committed = await updater.fail(code, failureOptions).catch((failureError: unknown) => {
        if (
          failureError instanceof ExtractionError &&
          failureError.failureReason === "lease-lost"
        ) {
          return false;
        }
        throw failureError;
      });
      if (!committed) {
        stats.leaseLost += 1;
        return;
      }
      if (code === "JOB_TIMEOUT") {
        stats.timedOut += 1;
        logger.warn("job timed out", { jobId: claim.id });
        return;
      }
      stats.failed += 1;
      logger.warn("job failed", { jobId: claim.id, code });
      await options.onJobSettled?.(claim.id, "failed").catch((hookError: unknown) => {
        logger.warn("post-job settlement hook failed", { jobId: claim.id, error: hookError });
      });
    } finally {
      clearInterval(heartbeat);
      clearTimeout(timeout);
      inFlight.delete(controller);
      if (browserLease) {
        const lease: BrowserLease = browserLease;
        await lease.release().catch(() => undefined);
      }
      await releaseScrapeClaim(options.db, claim).catch(() => undefined);
    }
  };

  const done = (async (): Promise<WorkerLoopStats> => {
    while (!stopping) {
      if (options.onMaintenanceTick && Date.now() - lastMaintenanceAt >= maintenanceIntervalMs) {
        lastMaintenanceAt = Date.now();
        await options.onMaintenanceTick().catch((error: unknown) => {
          logger.warn("worker maintenance tick failed", { error });
        });
      }
      if (pool.active >= concurrency) {
        await waitForStop(stopListeners, Math.min(pollMs, 50), () => stopping);
        continue;
      }
      let claim: ScrapeJobClaim | null = null;
      try {
        claim = await claimScrapeJob(options.db, { maxAttempts: options.maxAttempts });
      } catch (error) {
        logger.error("claim query failed", { error });
      }
      if (!claim) {
        idleDelay = Math.min(Math.round(idleDelay * 1.5), MAX_BACKOFF_MS);
        await waitForStop(stopListeners, idleDelay, () => stopping);
        continue;
      }
      if (stopping) {
        // A claim can race with shutdown; never start queued work after stop.
        await releaseScrapeClaim(options.db, claim).catch(() => undefined);
        break;
      }
      idleDelay = pollMs;
      logger.info("job claimed", { jobId: claim.id });
      void pool.run(() => runJob(claim));
    }
    await pool.drain();
    options.signal.removeEventListener("abort", stop);
    logger.info("worker loop stopped", { ...stats });
    return stats;
  })();

  return { done, stop };
}

function waitForStop(
  listeners: Set<() => void>,
  delayMs: number,
  isStopping: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    if (isStopping()) {
      resolve();
      return;
    }
    const done = (): void => {
      clearTimeout(timer);
      listeners.delete(done);
      resolve();
    };
    // The idle poll timer must keep the worker process alive; an unref'd timer
    // lets Node exit once the database pool goes idle.
    const timer = setTimeout(done, delayMs);
    listeners.add(done);
  });
}
