import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import {
  type InsertScrapeArtifactRow,
  type ScrapeArtifactRow,
  scrapeArtifactDeletions,
  scrapeArtifacts,
  scrapes,
} from "~/db/schema";
import { type ScrapeJobClaim, scrapeClaimPredicate } from "~/features/scrape/services/jobs/lease";
import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";
import type { ArtifactKind } from "~/features/scrape/types/results";
import { ExtractionError } from "~/lib/errors";
import {
  type ArtifactStore,
  artifactKey,
  EXTENSION_BY_CONTENT_TYPE,
} from "~/lib/storage/artifact-store";

const CONTENT_TYPE_BY_KIND: Record<ArtifactKind, ReadonlyArray<string>> = {
  html: ["text/html"],
  preview_html: ["text/html"],
  screenshot: ["image/jpeg"],
  image: [
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/avif",
    "image/svg+xml",
    "image/x-icon",
  ],
};

const SIZE_LIMIT_BY_KIND: Record<ArtifactKind, number> = {
  html: SCRAPE_ARTIFACT_LIMITS.html,
  preview_html: SCRAPE_ARTIFACT_LIMITS.preview_html,
  screenshot: SCRAPE_ARTIFACT_LIMITS.screenshot,
  image: SCRAPE_ARTIFACT_LIMITS.image,
};

export interface WriteArtifactInput {
  userId: string;
  scrapeId: string;
  kind: ArtifactKind;
  contentType: string;
  body: Uint8Array;
  /** When provided, the write is fenced to this live worker lease. */
  claim?: ScrapeJobClaim;
}

function normalizeContentType(contentType: string): string {
  return (contentType.split(";")[0] ?? "").trim().toLowerCase();
}

function validateArtifactInput(input: WriteArtifactInput): string {
  const contentType = normalizeContentType(input.contentType);
  if (!CONTENT_TYPE_BY_KIND[input.kind].includes(contentType)) {
    throw new ExtractionError(
      "ARTIFACT_INVALID",
      `Artifact kind ${input.kind} does not accept ${contentType || "an unknown content type"}.`,
      { failureReason: "artifact-invalid" },
    );
  }
  if (input.body.byteLength === 0) {
    throw new ExtractionError("ARTIFACT_INVALID", "Artifact content is empty.", {
      failureReason: "artifact-invalid",
    });
  }
  if (input.body.byteLength > SIZE_LIMIT_BY_KIND[input.kind]) {
    throw new ExtractionError("ARTIFACT_TOO_LARGE", "Artifact exceeds its size limit.", {
      failureReason: "artifact-too-large",
    });
  }
  return contentType;
}

async function assertQuota(
  db: Database,
  userId: string,
  scrapeId: string,
  incomingBytes: number,
): Promise<void> {
  const [scrapeUsage] = await db
    .select({ total: sql<number>`coalesce(sum(${scrapeArtifacts.byteLength}), 0)` })
    .from(scrapeArtifacts)
    .where(and(eq(scrapeArtifacts.scrapeId, scrapeId), eq(scrapeArtifacts.status, "active")));
  if (Number(scrapeUsage?.total ?? 0) + incomingBytes > SCRAPE_ARTIFACT_LIMITS.scrapeBytes) {
    throw new ExtractionError("ARTIFACT_TOO_LARGE", "Scrape artifact quota is exhausted.", {
      failureReason: "artifact-too-large",
    });
  }
  const [ownerUsage] = await db
    .select({ total: sql<number>`coalesce(sum(${scrapeArtifacts.byteLength}), 0)` })
    .from(scrapeArtifacts)
    .where(and(eq(scrapeArtifacts.userId, userId), eq(scrapeArtifacts.status, "active")));
  if (Number(ownerUsage?.total ?? 0) + incomingBytes > SCRAPE_ARTIFACT_LIMITS.ownerBytes) {
    throw new ExtractionError("ARTIFACT_TOO_LARGE", "Owner artifact quota is exhausted.", {
      failureReason: "artifact-too-large",
    });
  }
}

async function enqueueDeletion(
  db: Database,
  artifact: { id: string; scrapeId: string; userId: string; storageKey: string },
  reason: "failed-write" | "scrape-delete" | "orphan-cleanup" | "job-failure",
): Promise<void> {
  await db
    .insert(scrapeArtifactDeletions)
    .values({
      artifactId: artifact.id,
      scrapeId: artifact.scrapeId,
      userId: artifact.userId,
      storageKey: artifact.storageKey,
      reason,
    })
    .onConflictDoNothing({ target: scrapeArtifactDeletions.artifactId });
}

/**
 * Owner-scoped artifact write. The row is created as `pending` first, the
 * object is written, and the row becomes `active` only after the write
 * succeeds. Any failure removes the object, marks the row failed, and records a
 * durable deletion entry so an interrupted worker cannot leave an orphan.
 */
export async function writeArtifact(
  db: Database,
  store: ArtifactStore,
  input: WriteArtifactInput,
): Promise<ScrapeArtifactRow> {
  const contentType = validateArtifactInput(input);
  const extension = EXTENSION_BY_CONTENT_TYPE[contentType];
  if (!extension) {
    throw new ExtractionError("ARTIFACT_INVALID", "Artifact content type is unsupported.");
  }
  if (input.claim && (input.claim.id !== input.scrapeId || input.claim.userId !== input.userId)) {
    throw new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
      failureReason: "lease-lost",
    });
  }
  const [owner] = await db
    .select({ id: scrapes.id })
    .from(scrapes)
    .where(
      input.claim
        ? scrapeClaimPredicate(input.claim)
        : and(
            eq(scrapes.id, input.scrapeId),
            eq(scrapes.userId, input.userId),
            isNull(scrapes.deletedAt),
          ),
    )
    .limit(1);
  if (!owner) {
    throw new ExtractionError(
      "STORAGE_FAILED",
      input.claim ? "Job lease is no longer valid." : "Scrape not found for this owner.",
      input.claim ? { failureReason: "lease-lost" } : {},
    );
  }
  await assertQuota(db, input.userId, input.scrapeId, input.body.byteLength);

  const artifactId = crypto.randomUUID();
  const key = artifactKey(input.userId, input.scrapeId, input.kind, artifactId, extension);
  const sha256 = createHash("sha256").update(input.body).digest("hex");
  const [pending] = await db
    .insert(scrapeArtifacts)
    .values({
      id: artifactId,
      scrapeId: input.scrapeId,
      userId: input.userId,
      kind: input.kind,
      storageKey: key,
      contentType,
      byteLength: input.body.byteLength,
      sha256,
      status: "pending",
    } satisfies InsertScrapeArtifactRow)
    .returning();
  if (!pending) {
    throw new ExtractionError("STORAGE_FAILED");
  }

  try {
    await store.put({ key, body: input.body, contentType });
  } catch (error) {
    await store.delete(key).catch(() => undefined);
    await db
      .update(scrapeArtifacts)
      .set({ status: "failed", failureReason: "write-failed" })
      .where(and(eq(scrapeArtifacts.id, artifactId), eq(scrapeArtifacts.status, "pending")));
    await enqueueDeletion(db, pending, "failed-write");
    throw new ExtractionError("STORAGE_FAILED", "Artifact could not be written.", {
      cause: error,
    });
  }

  if (input.claim) {
    const [current] = await db
      .select({ id: scrapes.id })
      .from(scrapes)
      .where(scrapeClaimPredicate(input.claim))
      .limit(1);
    if (!current) {
      await store.delete(key).catch(() => undefined);
      await db
        .update(scrapeArtifacts)
        .set({ status: "failed", failureReason: "lease-lost" })
        .where(and(eq(scrapeArtifacts.id, artifactId), eq(scrapeArtifacts.status, "pending")));
      await enqueueDeletion(db, pending, "failed-write");
      throw new ExtractionError("STORAGE_FAILED", "Job lease is no longer valid.", {
        failureReason: "lease-lost",
      });
    }
  }

  const [active] = await db
    .update(scrapeArtifacts)
    .set({ status: "active" })
    .where(and(eq(scrapeArtifacts.id, artifactId), eq(scrapeArtifacts.status, "pending")))
    .returning();
  if (!active) {
    // The pending row was reclaimed (for example by the orphan sweeper) while the
    // write was in flight; remove the object so no untracked artifact survives.
    await store.delete(key).catch(() => undefined);
    throw new ExtractionError("STORAGE_FAILED", "Artifact row was no longer pending.", {
      failureReason: "lease-lost",
    });
  }
  return active;
}

export interface ReadArtifactInput {
  artifactId: string;
  userId: string;
  scrapeId?: string;
  signal?: AbortSignal;
}

export async function readArtifact(
  db: Database,
  store: ArtifactStore,
  input: ReadArtifactInput,
): Promise<{ row: ScrapeArtifactRow; body: Uint8Array }> {
  input.signal?.throwIfAborted();
  const [row] = await db
    .select()
    .from(scrapeArtifacts)
    .where(
      and(
        eq(scrapeArtifacts.id, input.artifactId),
        eq(scrapeArtifacts.userId, input.userId),
        eq(scrapeArtifacts.status, "active"),
        input.scrapeId === undefined ? undefined : eq(scrapeArtifacts.scrapeId, input.scrapeId),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ExtractionError("STORAGE_FAILED", "Artifact not found.");
  }
  if (!CONTENT_TYPE_BY_KIND[row.kind].includes(normalizeContentType(row.contentType))) {
    throw new ExtractionError(
      "ARTIFACT_INVALID",
      "Stored artifact metadata has an unsupported content type.",
      { failureReason: "artifact-invalid" },
    );
  }
  const stored = await store.get(row.storageKey, input.signal);
  input.signal?.throwIfAborted();
  if (!stored) {
    throw new ExtractionError("STORAGE_FAILED", "Artifact content is missing from storage.", {
      failureReason: "artifact-invalid",
    });
  }
  const digest = createHash("sha256").update(stored.body).digest("hex");
  if (digest !== row.sha256 || stored.body.byteLength !== row.byteLength) {
    throw new ExtractionError(
      "STORAGE_FAILED",
      "Stored artifact content does not match its recorded integrity metadata.",
      { failureReason: "artifact-invalid" },
    );
  }
  return { row, body: stored.body };
}

export async function deleteArtifact(
  db: Database,
  store: ArtifactStore,
  input: { artifactId: string; userId: string },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(scrapeArtifacts)
      .where(
        and(
          eq(scrapeArtifacts.id, input.artifactId),
          eq(scrapeArtifacts.userId, input.userId),
          inArray(scrapeArtifacts.status, ["active", "failed", "pending"]),
        ),
      )
      .for("update")
      .limit(1);
    if (!row) {
      return false;
    }
    await tx
      .update(scrapeArtifacts)
      .set({ status: "deleting" })
      .where(eq(scrapeArtifacts.id, row.id));
    await tx
      .insert(scrapeArtifactDeletions)
      .values({
        artifactId: row.id,
        scrapeId: row.scrapeId,
        userId: row.userId,
        storageKey: row.storageKey,
        reason: "scrape-delete",
      })
      .onConflictDoNothing({ target: scrapeArtifactDeletions.artifactId });
    await tx
      .update(scrapeArtifacts)
      .set({ status: "deleted", deletedAt: new Date() })
      .where(eq(scrapeArtifacts.id, row.id));
    await store.delete(row.storageKey).catch(() => undefined);
    return true;
  });
}

export async function processArtifactDeletions(
  db: Database,
  store: ArtifactStore,
  limit = 25,
): Promise<{ processed: number; failed: number }> {
  const pending = await db
    .select()
    .from(scrapeArtifactDeletions)
    .where(eq(scrapeArtifactDeletions.state, "pending"))
    .limit(limit);
  let processed = 0;
  let failed = 0;
  for (const entry of pending) {
    try {
      await store.delete(entry.storageKey);
      await db
        .update(scrapeArtifactDeletions)
        .set({ state: "completed", completedAt: new Date() })
        .where(eq(scrapeArtifactDeletions.id, entry.id));
      processed += 1;
    } catch (error) {
      failed += 1;
      await db
        .update(scrapeArtifactDeletions)
        .set({
          attempts: sql`${scrapeArtifactDeletions.attempts} + 1`,
          lastError: error instanceof Error ? error.message.slice(0, 500) : "unknown",
        })
        .where(eq(scrapeArtifactDeletions.id, entry.id));
    }
  }
  return { processed, failed };
}

/**
 * Reclaims pending artifact rows that a crashed worker left behind: the object
 * is removed, the row is marked failed, and a durable deletion entry is queued.
 */
export async function sweepOrphanedPendingArtifacts(
  db: Database,
  store: ArtifactStore,
  olderThan: Date,
  limit = 25,
): Promise<number> {
  const rows = await db
    .select()
    .from(scrapeArtifacts)
    .where(and(eq(scrapeArtifacts.status, "pending"), lt(scrapeArtifacts.createdAt, olderThan)))
    .limit(limit);
  let cleaned = 0;
  for (const row of rows) {
    const [reclaimed] = await db
      .update(scrapeArtifacts)
      .set({ status: "failed", failureReason: "orphan-cleanup" })
      .where(and(eq(scrapeArtifacts.id, row.id), eq(scrapeArtifacts.status, "pending")))
      .returning();
    if (!reclaimed) continue;
    await store.delete(row.storageKey).catch(() => undefined);
    await enqueueDeletion(db, row, "orphan-cleanup");
    cleaned += 1;
  }
  return cleaned;
}
