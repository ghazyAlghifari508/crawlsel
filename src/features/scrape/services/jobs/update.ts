import type { Database } from "~/db/index.server";
import { type ScrapeMetadata, type ScrapeRow, scrapes } from "~/db/schema";
import {
  canTransitionScrapeStatus,
  type ScrapeStatus,
  scrapeProgressForStatus,
} from "~/features/scrape/types/status";
import {
  ExtractionError,
  type ExtractionErrorCode,
  errorSourceForCode,
  extractionFailureReasonForCode,
} from "~/lib/errors";
import { resolveFailedAtStage, type ScrapeJobClaim, scrapeClaimPredicate } from "./lease";

interface ScrapeJobUpdateInput {
  status?: ScrapeStatus;
  metadata?: Partial<ScrapeMetadata>;
  columns?: Partial<Pick<ScrapeRow, "sourceUrl" | "domain" | "title">>;
}

interface ScrapeJobFailureOptions {
  message?: string;
  retryAfterSeconds?: number;
  httpStatus?: number;
  finalUrl?: string;
  failureReason?: ReturnType<typeof extractionFailureReasonForCode>;
}

export interface ScrapeJobUpdater {
  (input: ScrapeJobUpdateInput): Promise<void>;
  metadata(): ScrapeMetadata;
  status(): ScrapeStatus;
  complete(metadataPatch?: Partial<ScrapeMetadata>): Promise<boolean>;
  fail(code: ExtractionErrorCode, options?: ScrapeJobFailureOptions): Promise<boolean>;
}

function leaseLost(): ExtractionError {
  return new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
    failureReason: "lease-lost",
  });
}

/**
 * Fenced writer for one claimed job. Every write includes the claim token and a
 * live lease, so a worker that lost its lease can never commit progress or a
 * terminal state.
 */
export function createScrapeJobUpdater(
  db: Database,
  scrape: ScrapeRow,
  claim: ScrapeJobClaim,
): ScrapeJobUpdater {
  let currentStatus: ScrapeStatus = scrape.status;
  let currentMetadata: ScrapeMetadata = { ...scrape.metadata };

  const write = async (patch: Partial<typeof scrapes.$inferInsert>): Promise<boolean> => {
    const now = new Date();
    const rows = await db
      .update(scrapes)
      .set({ ...patch, updatedAt: now })
      .where(scrapeClaimPredicate(claim, now))
      .returning({ id: scrapes.id });
    return rows.length === 1;
  };

  const updater = (async (input: ScrapeJobUpdateInput) => {
    if (input.status) {
      if (!canTransitionScrapeStatus(currentStatus, input.status)) {
        throw new ExtractionError(
          "UNEXPECTED_ERROR",
          `Invalid job status transition ${currentStatus} -> ${input.status}`,
        );
      }
      currentMetadata = {
        ...currentMetadata,
        ...input.metadata,
        mode: scrape.mode,
        stage: input.status,
        progress: scrapeProgressForStatus(input.status, scrape.mode),
        stageStartedAt: new Date().toISOString(),
      };
      currentStatus = input.status;
    } else if (input.metadata) {
      currentMetadata = { ...currentMetadata, ...input.metadata };
    }

    const terminal = input.status === "completed" || input.status === "failed";
    const committed = await write({
      ...input.columns,
      metadata: currentMetadata,
      ...(input.status ? { status: input.status } : {}),
      ...(terminal ? { jobToken: null, leaseExpiresAt: null } : {}),
    });
    if (!committed) {
      throw leaseLost();
    }
  }) as ScrapeJobUpdater;

  updater.metadata = () => currentMetadata;
  updater.status = () => currentStatus;
  updater.complete = async (metadataPatch = {}) => {
    if (!canTransitionScrapeStatus(currentStatus, "completed")) {
      return false;
    }
    currentMetadata = {
      ...currentMetadata,
      ...metadataPatch,
      mode: scrape.mode,
      stage: "completed",
      progress: scrapeProgressForStatus("completed", scrape.mode),
      stageStartedAt: new Date().toISOString(),
    };
    const committed = await write({
      status: "completed",
      jobToken: null,
      leaseExpiresAt: null,
      metadata: currentMetadata,
    });
    if (committed) {
      currentStatus = "completed";
    }
    return committed;
  };
  updater.fail = async (code, options = {}) => {
    const now = new Date();
    const retryAfterExpiresAt =
      options.retryAfterSeconds === undefined
        ? undefined
        : new Date(now.getTime() + options.retryAfterSeconds * 1000).toISOString();
    const metadata: ScrapeMetadata = {
      ...currentMetadata,
      mode: scrape.mode,
      stage: "failed",
      progress: 0,
      stageStartedAt: now.toISOString(),
      errorMessage: options.message,
      errorDetail: code,
      errorSource: errorSourceForCode(code),
      failureReason: options.failureReason ?? extractionFailureReasonForCode(code),
      failedAtStage: resolveFailedAtStage(currentStatus),
      ...(options.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: options.retryAfterSeconds }),
      ...(retryAfterExpiresAt === undefined ? {} : { retryAfterExpiresAt }),
      ...(options.httpStatus === undefined
        ? {}
        : { httpStatus: options.httpStatus, responseReceived: true }),
      ...(options.finalUrl === undefined ? {} : { finalUrl: options.finalUrl }),
    };
    const committed = await write({
      status: "failed",
      jobToken: null,
      leaseExpiresAt: null,
      metadata,
    });
    if (committed) {
      currentStatus = "failed";
      currentMetadata = metadata;
    }
    return committed;
  };
  return updater;
}
