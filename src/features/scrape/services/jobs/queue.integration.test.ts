import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapes } from "~/db/schema";
import {
  claimScrapeJob,
  releaseScrapeClaim,
  renewScrapeClaim,
} from "~/features/scrape/services/jobs/claim";
import { createScrapeJob } from "~/features/scrape/services/jobs/create";
import {
  isScrapeClaimCurrent,
  isScrapeJobEligible,
  resolveFailedAtStage,
  SCRAPE_JOB_LEASE_MS,
} from "~/features/scrape/services/jobs/lease";
import { retryScrapeJob } from "~/features/scrape/services/jobs/retry";
import { createScrapeJobUpdater } from "~/features/scrape/services/jobs/update";
import { createQueueTestFixture, htmlRequest } from "~/features/scrape/tests/queue-fixture";

const { connection, owner } = createQueueTestFixture();

describe("queue lease helpers", () => {
  const now = new Date("2026-01-01T00:01:00Z");

  it("reclaims interrupted jobs only after lease expiry", () => {
    expect(isScrapeJobEligible("capturing", new Date("2026-01-01T00:00:00Z"), now)).toBe(true);
    expect(isScrapeJobEligible("capturing", new Date("2026-01-01T00:02:00Z"), now)).toBe(false);
    expect(isScrapeJobEligible("completed", null, now)).toBe(false);
    expect(isScrapeJobEligible("failed", null, now)).toBe(false);
    expect(isScrapeJobEligible("queued", null, now)).toBe(true);
  });

  it("rejects stale tokens and expired claims", () => {
    const row = { jobToken: "current", leaseExpiresAt: new Date("2026-01-01T00:02:00Z") };
    expect(isScrapeClaimCurrent(row, "current", now)).toBe(true);
    expect(isScrapeClaimCurrent(row, "previous", now)).toBe(false);
    expect(isScrapeClaimCurrent({ ...row, leaseExpiresAt: now }, "current", now)).toBe(false);
  });

  it("resolves the honest failed stage", () => {
    expect(resolveFailedAtStage("capturing")).toBe("capturing");
    expect(resolveFailedAtStage("completed")).toBe("queued");
    expect(resolveFailedAtStage(undefined)).toBe("queued");
  });
});

describe("job creation and idempotency", () => {
  it("validates requests, normalizes URLs, and stores queued metadata", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, {
      userId,
      request: { url: "sample.example/path#fragment", mode: "html" },
    });
    expect(job).toMatchObject({
      userId,
      sourceUrl: "https://sample.example/path",
      domain: "sample.example",
      mode: "html",
      status: "queued",
      jobAttempts: 0,
      jobToken: null,
      leaseExpiresAt: null,
    });
    expect(job.metadata).toMatchObject({ stage: "queued", progress: 15, mode: "html" });
    expect(job.request).toMatchObject({ url: "https://sample.example/path", mode: "html" });
  });

  it("replays the same idempotency key and rejects a different payload", async () => {
    const userId = await owner();
    const key = "idempotency-key-1234567890";
    const first = await createScrapeJob(connection.db, {
      userId,
      request: htmlRequest(),
      idempotencyKey: key,
    });
    const replay = await createScrapeJob(connection.db, {
      userId,
      request: htmlRequest(),
      idempotencyKey: key,
    });
    expect(replay.id).toBe(first.id);
    await expect(
      createScrapeJob(connection.db, {
        userId,
        request: htmlRequest("https://other.example/"),
        idempotencyKey: key,
      }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      createScrapeJob(connection.db, { userId, request: htmlRequest(), idempotencyKey: "short" }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("deduplicates identical active jobs and enforces the per-user active limit", async () => {
    const userId = await owner();
    const first = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const duplicate = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    expect(duplicate.id).toBe(first.id);

    const second = await createScrapeJob(connection.db, {
      userId,
      request: htmlRequest("https://second.example/"),
    });
    expect(second.id).not.toBe(first.id);
    await expect(
      createScrapeJob(connection.db, {
        userId,
        request: htmlRequest("https://third.example/"),
      }),
    ).rejects.toMatchObject({ code: "QUEUE_CAPACITY" });
  });
});

describe("atomic claiming, heartbeat, leases and fencing", () => {
  it("claims concurrently with SKIP LOCKED without double assignment", async () => {
    const userA = await owner();
    const userB = await owner();
    const jobA = await createScrapeJob(connection.db, { userId: userA, request: htmlRequest() });
    const jobB = await createScrapeJob(connection.db, {
      userId: userB,
      request: htmlRequest("https://second.example/"),
    });
    const claims = await Promise.all([
      claimScrapeJob(connection.db),
      claimScrapeJob(connection.db),
    ]);
    const ids = claims
      .map((claim) => claim?.id)
      .filter(Boolean)
      .sort();
    expect(ids).toEqual([jobA.id, jobB.id].sort());
    expect(new Set(claims.map((claim) => claim?.token)).size).toBe(2);
    expect(await claimScrapeJob(connection.db)).toBeNull();
  });

  it("renews a live lease, rejects an expired lease, and releases the claim", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const start = new Date("2026-01-01T00:00:00Z");
    const claim = await claimScrapeJob(connection.db, { now: start });
    expect(claim).not.toBeNull();
    if (!claim) return;
    expect(
      await renewScrapeClaim(connection.db, claim, { now: new Date(start.getTime() + 30_000) }),
    ).toBe(true);
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    expect(row?.leaseExpiresAt).toEqual(new Date(start.getTime() + SCRAPE_JOB_LEASE_MS + 30_000));
    expect(row?.metadata.workerHeartbeatAt).toBe(new Date(start.getTime() + 30_000).toISOString());

    expect(
      await renewScrapeClaim(connection.db, claim, {
        now: new Date(start.getTime() + 10 * 60_000),
      }),
    ).toBe(false);
    expect(await releaseScrapeClaim(connection.db, claim)).toBe(true);
    expect(await releaseScrapeClaim(connection.db, claim)).toBe(false);
    const [released] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    expect(released).toMatchObject({ jobToken: null, leaseExpiresAt: null });
  });

  it("recovers interrupted jobs after lease expiry and fails exhausted attempts", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const t0 = new Date("2026-01-01T00:00:00Z");
    const first = await claimScrapeJob(connection.db, { now: t0, leaseMs: 1000, maxAttempts: 2 });
    expect(first).not.toBeNull();
    await connection.db
      .update(scrapes)
      .set({ metadata: { stage: "capturing", progress: 40, mode: "html" } })
      .where(eq(scrapes.id, job.id));
    const second = await claimScrapeJob(connection.db, {
      now: new Date(t0.getTime() + 2000),
      leaseMs: 1000,
      maxAttempts: 2,
    });
    expect(second).not.toBeNull();
    expect(second?.token).not.toBe(first?.token);
    const [attempted] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    expect(attempted?.jobAttempts).toBe(2);

    // Lease expires again with max attempts already reached: recovery must mark it failed.
    expect(
      await claimScrapeJob(connection.db, {
        now: new Date(t0.getTime() + 5000),
        maxAttempts: 2,
      }),
    ).toBeNull();
    const [failed] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    expect(failed).toMatchObject({
      status: "failed",
      jobToken: null,
      leaseExpiresAt: null,
    });
    expect(failed?.metadata).toMatchObject({
      errorDetail: "WORKER_INTERRUPTED",
      errorSource: "worker",
      failureReason: "worker-interrupted",
      failedAtStage: "capturing",
      stage: "failed",
    });
  });

  it("rejects stale-worker writes after lease loss and accepts fenced updates", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const t0 = new Date();
    const first = await claimScrapeJob(connection.db, { now: t0, leaseMs: 1000 });
    if (!first) throw new Error("Expected claim");
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!row) throw new Error("Expected row");
    const updater = createScrapeJobUpdater(connection.db, row, first);
    await updater({ status: "capturing", metadata: { activity: "Loading" } });
    expect(updater.metadata()).toMatchObject({ stage: "capturing", activity: "Loading" });

    // A second worker claims after expiry; the first worker is now stale.
    const second = await claimScrapeJob(connection.db, {
      now: new Date(t0.getTime() + 2000),
      leaseMs: 60_000,
    });
    expect(second?.id).toBe(job.id);
    await expect(updater({ metadata: { activity: "Stale write" } })).rejects.toMatchObject({
      code: "STORAGE_FAILED",
      failureReason: "lease-lost",
    });
    await expect(updater.fail("CAPTURE_FAILED")).resolves.toBe(false);
    expect(await updater.complete({ htmlBytes: 10 })).toBe(false);

    if (!second) throw new Error("Expected second claim");
    const [current] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!current) throw new Error("Expected current row");
    const secondUpdater = createScrapeJobUpdater(connection.db, current, second);
    expect(await secondUpdater.complete({ htmlBytes: 120 })).toBe(true);
    const [completed] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    expect(completed).toMatchObject({ status: "completed", jobToken: null, leaseExpiresAt: null });
    expect(completed?.metadata).toMatchObject({
      stage: "completed",
      progress: 100,
      htmlBytes: 120,
    });
  });

  it("persists classified failure evidence with the honest failed stage", async () => {
    const userId = await owner();
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const claim = await claimScrapeJob(connection.db);
    if (!claim) throw new Error("Expected claim");
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!row) throw new Error("Expected row");
    const updater = createScrapeJobUpdater(connection.db, row, claim);
    await updater({ status: "capturing" });
    const persisted = await updater.fail("WEBSITE_RATE_LIMITED", {
      retryAfterSeconds: 30,
      httpStatus: 429,
      finalUrl: "https://sample.example/",
    });
    expect(persisted).toBe(true);
    const [failed] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    expect(failed?.status).toBe("failed");
    expect(failed?.metadata).toMatchObject({
      errorDetail: "WEBSITE_RATE_LIMITED",
      errorSource: "website",
      failureReason: "rate-limited",
      failedAtStage: "capturing",
      retryAfterSeconds: 30,
      httpStatus: 429,
      responseReceived: true,
      finalUrl: "https://sample.example/",
    });
    expect(failed?.metadata.retryAfterExpiresAt).toBeTypeOf("string");
  });
});

describe("explicit retry transaction", () => {
  async function failedJob(userId: string, errorCode = "CAPTURE_FAILED") {
    const job = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    const claim = await claimScrapeJob(connection.db);
    if (!claim) throw new Error("Expected claim");
    const [row] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!row) throw new Error("Expected row");
    const updater = createScrapeJobUpdater(connection.db, row, claim);
    await updater.fail(errorCode as "CAPTURE_FAILED", {
      message: "failed",
      ...(errorCode === "WEBSITE_RATE_LIMITED" ? { retryAfterSeconds: 60 } : {}),
    });
    const [failed] = await connection.db.select().from(scrapes).where(eq(scrapes.id, job.id));
    if (!failed) throw new Error("Expected failed row");
    return failed;
  }

  it("clears failure evidence and requeues the same row atomically", async () => {
    const userId = await owner();
    const failed = await failedJob(userId);
    const retried = await retryScrapeJob(connection.db, { scrapeId: failed.id, userId });
    expect(retried.id).toBe(failed.id);
    expect(retried).toMatchObject({
      status: "queued",
      jobAttempts: 0,
      jobToken: null,
      leaseExpiresAt: null,
    });
    expect(retried.metadata).toMatchObject({ stage: "queued", progress: 15, mode: "html" });
    for (const key of [
      "errorMessage",
      "errorDetail",
      "errorSource",
      "failureReason",
      "failedAtStage",
      "retryAfterSeconds",
      "retryAfterExpiresAt",
    ] as const) {
      expect(retried.metadata[key]).toBeUndefined();
    }
    expect(retried.jobAttempts).toBe(0);
  });

  it("refuses non-failed, non-retryable, cooled-down, cross-tenant and capacity-limited retries", async () => {
    const userId = await owner();
    const other = await owner();
    const queued = await createScrapeJob(connection.db, { userId, request: htmlRequest() });
    await expect(
      retryScrapeJob(connection.db, { scrapeId: queued.id, userId }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const nonRetryable = await failedJob(userId, "INVALID_URL");
    await expect(
      retryScrapeJob(connection.db, { scrapeId: nonRetryable.id, userId }),
    ).rejects.toMatchObject({ code: "INVALID_URL" });
    await expect(
      retryScrapeJob(connection.db, { scrapeId: nonRetryable.id, userId: other }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });

    const cooled = await failedJob(other, "WEBSITE_RATE_LIMITED");
    await expect(
      retryScrapeJob(connection.db, { scrapeId: cooled.id, userId: other }),
    ).rejects.toMatchObject({ code: "WEBSITE_RATE_LIMITED" });

    const retryable = await failedJob(userId, "CAPTURE_FAILED");
    const fresh = await createScrapeJob(connection.db, {
      userId,
      request: htmlRequest("https://second.example/"),
    });
    expect(fresh.id).toBeTruthy();
    const second = await createScrapeJob(connection.db, {
      userId,
      request: htmlRequest("https://third.example/"),
    });
    expect(second.id).toBeTruthy();
    await expect(
      retryScrapeJob(connection.db, { scrapeId: retryable.id, userId }),
    ).rejects.toMatchObject({ code: "QUEUE_CAPACITY" });
  });
});
