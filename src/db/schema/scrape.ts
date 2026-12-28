import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignSettings, ScrapeRequest } from "~/features/scrape/types/request";
import type { PreviewReport } from "~/features/scrape/types/results";
import type { ACTIVE_SCRAPE_STATUSES } from "~/features/scrape/types/status";
import { SCRAPE_MODES, SCRAPE_STATUSES } from "~/features/scrape/types/status";
import type { ImageSkipCounts } from "~/features/scrape/utils/images/candidates";
import type {
  ExtractionErrorCode,
  ExtractionErrorSource,
  ExtractionFailureReason,
} from "~/lib/errors";
import { users } from "./auth";

export type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";

import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";

export type ScrapeImageDiscovery = "found" | "none" | "capture-failed" | "discovery-failed";
export type ScrapeImageOutcome = "complete" | "partial" | "empty" | "all-failed";

export interface ScrapeMetadata {
  mode?: ScrapeMode;
  stage?: ScrapeStatus;
  progress?: number;
  stageStartedAt?: string;
  activity?: string;
  activityStartedAt?: string;
  timings?: Record<string, number>;
  attempt?: number;
  capturedAt?: string;
  finalUrl?: string;
  viewport?: { width: number; height: number };
  captureMode?: string;
  htmlBytes?: number;
  previewHtmlBytes?: number;
  preview?: PreviewReport;
  responseReceived?: boolean;
  httpStatus?: number;
  resourceLoadTimedOut?: boolean;
  assetFetchFailures?: number;
  iframesInlined?: number;
  iframesSkipped?: number;
  visualEvidence?: ValidatedVisualEvidence;
  designSettings?: DesignSettings;
  htmlArtifactId?: string;
  previewHtmlArtifactId?: string;
  screenshotArtifactId?: string;
  errorMessage?: string;
  errorDetail?: ExtractionErrorCode | string;
  errorSource?: ExtractionErrorSource;
  failureReason?: ExtractionFailureReason;
  failedAtStage?: ScrapeStatus;
  retryAfterSeconds?: number;
  retryAfterExpiresAt?: string;
  workerHeartbeatAt?: string;
  workerHealth?: string;
  idempotencyKey?: string;
  designModelVersion?: number;
  designDocumentVersion?: number;
  /** Actual outcome of optional AI enrichment; never inferred from a document. */
  aiEnrichment?: "applied" | "unavailable";
  aiEnrichmentDetail?: string;
  aiEnrichmentCause?: string;
  /** Bounded AI-only retry state, persisted for cross-process coordination. */
  aiEnrichmentAttempts?: number;
  aiEnrichmentState?: "idle" | "running";
  aiEnrichmentToken?: string;
  aiEnrichmentLeaseExpiresAt?: string;
  aiEnrichmentUpdatedAt?: string;
  visitedPages?: number;
  discoveredPages?: number;
  completedPages?: number;
  skippedPages?: number;
  failedResources?: number;
  discoveredImages?: number;
  processedImages?: number;
  savedImages?: number;
  pendingImages?: number;
  duplicateCandidates?: number;
  skippedCandidates?: number;
  imageSkipReasons?: ImageSkipCounts;
  imageDiscovery?: ScrapeImageDiscovery;
  imageOutcome?: ScrapeImageOutcome;
}

export interface CrawlHeading {
  id?: string;
  level: number;
  text: string;
}

export interface CrawlSection {
  id?: string;
  title: string | null;
  level: number | null;
  text: string;
}

export interface CrawlPageContent {
  outgoingPages?: string[];
  description: string | null;
  headings: string[];
  text: string;
  links: string[];
  images: string[];
  patterns: string[];
  headingLevels?: CrawlHeading[];
  sections?: CrawlSection[];
  internalLinks?: string[];
  externalLinks?: string[];
}

export interface ImageEvidence {
  sources: string[];
  alt: string | null;
  classificationReason?: string;
  dimensionError?: string;
}

export const scrapes = pgTable(
  "scrapes",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceUrl: text("source_url").notNull(),
    domain: text("domain").notNull(),
    title: text("title"),
    mode: text("mode", { enum: SCRAPE_MODES }).notNull().default("design"),
    status: text("status", { enum: SCRAPE_STATUSES }).notNull().default("queued"),
    request: jsonb("request").$type<ScrapeRequest>(),
    metadata: jsonb("metadata").$type<ScrapeMetadata>().notNull().default({}),
    jobToken: text("job_token"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    jobAttempts: integer("job_attempts").notNull().default(0),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("scrapes_user_id_idx").on(table.userId),
    index("scrapes_queue_idx").on(table.status, table.leaseExpiresAt, table.createdAt),
    unique("scrapes_id_user_id_unique").on(table.id, table.userId),
    check("scrapes_job_attempts_check", sql`${table.jobAttempts} >= 0`),
  ],
);

export const scrapePages = pgTable(
  "scrape_pages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    scrapeId: text("scrape_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    parentUrl: text("parent_url"),
    depth: integer("depth").notNull(),
    status: text("status", { enum: ["queued", "completed", "failed", "skipped"] })
      .notNull()
      .default("queued"),
    title: text("title"),
    httpStatus: integer("http_status"),
    content: jsonb("content").$type<CrawlPageContent>(),
    error: text("error"),
    failureCode: text("failure_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("scrape_pages_owner_url_idx").on(table.userId, table.scrapeId, table.url),
    index("scrape_pages_scrape_id_idx").on(table.scrapeId),
    foreignKey({
      name: "scrape_pages_scrape_owner_fk",
      columns: [table.scrapeId, table.userId],
      foreignColumns: [scrapes.id, scrapes.userId],
    }).onDelete("cascade"),
    check("scrape_pages_depth_check", sql`${table.depth} >= 0`),
  ],
);

export const scrapeArtifacts = pgTable(
  "scrape_artifacts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    scrapeId: text("scrape_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["html", "preview_html", "screenshot", "image"] }).notNull(),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    byteLength: integer("byte_length").notNull(),
    sha256: text("sha256").notNull(),
    status: text("status", { enum: ["pending", "active", "deleting", "deleted", "failed"] })
      .notNull()
      .default("pending"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    unique("scrape_artifacts_storage_key_unique").on(table.storageKey),
    unique("scrape_artifacts_id_user_id_unique").on(table.id, table.userId),
    uniqueIndex("scrape_artifacts_scrape_kind_sha_idx").on(
      table.scrapeId,
      table.kind,
      table.sha256,
    ),
    index("scrape_artifacts_owner_scope_idx").on(table.userId, table.scrapeId, table.kind),
    index("scrape_artifacts_pending_idx").on(table.status, table.createdAt),
    foreignKey({
      name: "scrape_artifacts_scrape_owner_fk",
      columns: [table.scrapeId, table.userId],
      foreignColumns: [scrapes.id, scrapes.userId],
    }).onDelete("cascade"),
    check("scrape_artifacts_byte_length_check", sql`${table.byteLength} > 0`),
    check("scrape_artifacts_sha256_check", sql`${table.sha256} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const scrapeImages = pgTable(
  "scrape_images",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    scrapeId: text("scrape_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    pageUrl: text("page_url").notNull(),
    artifactId: text("artifact_id").references(() => scrapeArtifacts.id, {
      onDelete: "set null",
    }),
    failureCode: text("failure_code"),
    httpStatus: integer("http_status"),
    format: text("format"),
    width: integer("width"),
    height: integer("height"),
    classification: text("classification", {
      enum: ["logo", "icon", "illustration", "photograph", "screenshot"],
    }),
    evidence: jsonb("evidence").$type<ImageEvidence>().notNull(),
    status: text("status", { enum: ["queued", "completed", "failed"] })
      .notNull()
      .default("queued"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("scrape_images_owner_url_idx").on(table.userId, table.scrapeId, table.url),
    index("scrape_images_scrape_id_idx").on(table.scrapeId),
    index("scrape_images_artifact_id_idx").on(table.artifactId),
    foreignKey({
      name: "scrape_images_scrape_owner_fk",
      columns: [table.scrapeId, table.userId],
      foreignColumns: [scrapes.id, scrapes.userId],
    }).onDelete("cascade"),
    check(
      "scrape_images_dimensions_check",
      sql`(${table.width} IS NULL OR ${table.width} > 0) AND (${table.height} IS NULL OR ${table.height} > 0)`,
    ),
  ],
);

export const scrapeDocuments = pgTable(
  "scrape_documents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    scrapeId: text("scrape_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    designMd: text("design_md").notNull(),
    modelVersion: integer("model_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("scrape_documents_owner_version_idx").on(table.scrapeId, table.version),
    index("scrape_documents_scrape_created_idx").on(table.scrapeId, table.createdAt),
    foreignKey({
      name: "scrape_documents_scrape_owner_fk",
      columns: [table.scrapeId, table.userId],
      foreignColumns: [scrapes.id, scrapes.userId],
    }).onDelete("cascade"),
    check("scrape_documents_version_check", sql`${table.version} > 0`),
    check(
      "scrape_documents_size_check",
      sql`octet_length(${table.designMd}) BETWEEN 1 AND 2000000`,
    ),
  ],
);

export const scrapeArtifactDeletions = pgTable(
  "scrape_artifact_deletions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Deletion outbox rows are operational records: they survive artifact and
    // owner deletion so a stored object can still be removed durably.
    artifactId: text("artifact_id").references(() => scrapeArtifacts.id, {
      onDelete: "set null",
    }),
    scrapeId: text("scrape_id").notNull(),
    userId: text("user_id").notNull(),
    storageKey: text("storage_key").notNull(),
    reason: text("reason", {
      enum: ["failed-write", "scrape-delete", "orphan-cleanup", "job-failure"],
    }).notNull(),
    state: text("state", { enum: ["pending", "completed", "failed"] })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    unique("scrape_artifact_deletions_artifact_unique").on(table.artifactId),
    index("scrape_artifact_deletions_state_idx").on(table.state, table.createdAt),
    index("scrape_artifact_deletions_owner_idx").on(table.userId, table.scrapeId),
    check("scrape_artifact_deletions_attempts_check", sql`${table.attempts} >= 0`),
  ],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(1),
  },
  (table) => [
    uniqueIndex("rate_limits_owner_action_window_idx").on(
      table.userId,
      table.action,
      table.windowStart,
    ),
    check("rate_limits_count_check", sql`${table.count} >= 0`),
  ],
);

export type ScrapeRow = typeof scrapes.$inferSelect;
export type InsertScrapeRow = typeof scrapes.$inferInsert;
export type ScrapePageRow = typeof scrapePages.$inferSelect;
export type InsertScrapePageRow = typeof scrapePages.$inferInsert;
export type ScrapeImageRow = typeof scrapeImages.$inferSelect;
export type InsertScrapeImageRow = typeof scrapeImages.$inferInsert;
export type ScrapeDocumentRow = typeof scrapeDocuments.$inferSelect;
export type InsertScrapeDocumentRow = typeof scrapeDocuments.$inferInsert;
export type ScrapeArtifactRow = typeof scrapeArtifacts.$inferSelect;
export type InsertScrapeArtifactRow = typeof scrapeArtifacts.$inferInsert;
export type ScrapeArtifactDeletionRow = typeof scrapeArtifactDeletions.$inferSelect;
export type ActiveScrapeStatus = (typeof ACTIVE_SCRAPE_STATUSES)[number];
