import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import {
  TEMPLATE_ARTIFACT_KINDS,
  TEMPLATE_ARTIFACT_STATUSES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_CREATION_INTENT_STATUSES,
  TEMPLATE_CREATION_SOURCES,
  TEMPLATE_REDISTRIBUTION,
  TEMPLATE_STATUSES,
  TEMPLATE_TYPES,
} from "~/features/templates/types/template";
import { users } from "./auth";
import { scrapes } from "./scrape";

/**
 * Curated template catalog. Rows hold browsable metadata only; every source,
 * preview, package and image lives in object storage and is described by
 * `template_artifacts`.
 */
export const templates = pgTable(
  "templates",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    slug: text("slug").notNull(),
    type: text("type", { enum: TEMPLATE_TYPES }).notNull(),
    name: text("name").notNull(),
    shortDescription: text("short_description"),
    description: text("description"),
    category: text("category", { enum: TEMPLATE_CATEGORIES }),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    originalUrl: text("original_url"),
    authorName: text("author_name"),
    authorUrl: text("author_url"),
    licenseId: text("license_id"),
    licenseNotes: text("license_notes"),
    redistribution: text("redistribution", { enum: TEMPLATE_REDISTRIBUTION })
      .notNull()
      .default("unverified"),
    /** Internal evidence for the redistribution decision; never shown to users. */
    redistributionNote: text("redistribution_note"),
    thumbnailAlt: text("thumbnail_alt"),
    status: text("status", { enum: TEMPLATE_STATUSES }).notNull().default("draft"),
    /** Provenance only. Artifacts are copied, so the extraction stays independent. */
    sourceScrapeId: text("source_scrape_id").references(() => scrapes.id, {
      onDelete: "set null",
    }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    /** Start of the current publication; drives the stable catalog order. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    // Stays reserved after deletion so an old link can never point somewhere new.
    uniqueIndex("templates_slug_unique").on(table.slug),
    // `nullsFirst` matches `ORDER BY ... DESC`, so the index serves the ordering.
    index("templates_catalog_idx")
      .on(table.publishedAt.desc().nullsFirst(), table.id.desc().nullsFirst())
      .where(sql`${table.status} = 'published'`),
    index("templates_catalog_filter_idx")
      .on(
        table.type,
        table.category,
        table.publishedAt.desc().nullsFirst(),
        table.id.desc().nullsFirst(),
      )
      .where(sql`${table.status} = 'published'`),
    index("templates_tags_idx").using("gin", table.tags),
    check("templates_type_check", sql`${table.type} IN ('design_md', 'html')`),
    check("templates_status_check", sql`${table.status} IN ('draft', 'published', 'unpublished')`),
    check(
      "templates_slug_check",
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(${table.slug}) <= 80`,
    ),
    check("templates_name_check", sql`char_length(${table.name}) BETWEEN 1 AND 120`),
    check("templates_tags_check", sql`cardinality(${table.tags}) <= 10`),
    check(
      "templates_publication_check",
      sql`${table.status} <> 'published' OR (
        ${table.publishedAt} IS NOT NULL AND ${table.deletedAt} IS NULL
        AND ${table.shortDescription} IS NOT NULL AND ${table.category} IS NOT NULL
        AND ${table.licenseId} IS NOT NULL AND ${table.redistribution} = 'permitted'
      )`,
    ),
  ],
);

export const templateArtifacts = pgTable(
  "template_artifacts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // `restrict`: stored objects must be removed before a row can disappear.
    templateId: text("template_id")
      .notNull()
      .references(() => templates.id, { onDelete: "restrict" }),
    kind: text("kind", { enum: TEMPLATE_ARTIFACT_KINDS }).notNull(),
    /** Relative path of a supporting asset; empty for every single-file kind. */
    path: text("path").notNull().default(""),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    byteLength: integer("byte_length").notNull(),
    sha256: text("sha256").notNull(),
    version: integer("version").notNull(),
    status: text("status", { enum: TEMPLATE_ARTIFACT_STATUSES }).notNull().default("pending"),
    width: integer("width"),
    height: integer("height"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("template_artifacts_storage_key_unique").on(table.storageKey),
    // Also indexes the foreign key, since `template_id` leads.
    uniqueIndex("template_artifacts_slot_version_unique").on(
      table.templateId,
      table.kind,
      table.path,
      table.version,
    ),
    uniqueIndex("template_artifacts_active_slot_unique")
      .on(table.templateId, table.kind, table.path)
      .where(sql`${table.status} = 'active'`),
    check(
      "template_artifacts_kind_check",
      sql`${table.kind} IN ('design_md', 'design_data', 'html_source', 'html_preview', 'html_package', 'asset', 'thumbnail', 'favicon')`,
    ),
    check(
      "template_artifacts_status_check",
      sql`${table.status} IN ('pending', 'active', 'superseded', 'failed')`,
    ),
    check("template_artifacts_path_check", sql`(${table.kind} = 'asset') = (${table.path} <> '')`),
    check("template_artifacts_byte_length_check", sql`${table.byteLength} > 0`),
    check("template_artifacts_sha256_check", sql`${table.sha256} ~ '^[0-9a-f]{64}$'`),
    check("template_artifacts_version_check", sql`${table.version} > 0`),
  ],
);

export const templateCreationIntents = pgTable(
  "template_creation_intents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    source: text("source", { enum: TEMPLATE_CREATION_SOURCES }).notNull(),
    templateType: text("template_type", { enum: TEMPLATE_TYPES }).notNull(),
    sourceUrl: text("source_url").notNull(),
    sourceHostname: text("source_hostname").notNull(),
    /** Extraction job linked as source or triggered for this intent. */
    scrapeId: text("scrape_id").references(() => scrapes.id, { onDelete: "set null" }),
    /** Draft created or resumed by this intent; never auto-published. */
    templateId: text("template_id").references(() => templates.id, { onDelete: "set null" }),
    status: text("status", { enum: TEMPLATE_CREATION_INTENT_STATUSES })
      .notNull()
      .default("awaiting_extraction"),
    rightsConfirmed: boolean("rights_confirmed").notNull().default(false),
    rightsConfirmedAt: timestamp("rights_confirmed_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key").notNull(),
    ingestionToken: text("ingestion_token"),
    ingestionLeaseExpiresAt: timestamp("ingestion_lease_expires_at", { withTimezone: true }),
    ingestionAttempts: integer("ingestion_attempts").notNull().default(0),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("template_creation_intents_creator_idem_unique").on(
      table.createdBy,
      table.idempotencyKey,
    ),
    // At most one extract-from-URL intent per extraction job; separate explicit
    // import intents may intentionally create distinct drafts from one scrape.
    uniqueIndex("template_creation_intents_extract_scrape_unique")
      .on(table.scrapeId)
      .where(sql`${table.scrapeId} IS NOT NULL AND ${table.source} = 'extract'`),
    index("template_creation_intents_active_idx").on(
      table.status,
      table.ingestionLeaseExpiresAt,
      table.createdAt,
    ),
    index("template_creation_intents_creator_created_idx").on(table.createdBy, table.createdAt),
    check("template_creation_intents_source_check", sql`${table.source} IN ('import', 'extract')`),
    check(
      "template_creation_intents_type_check",
      sql`${table.templateType} IN ('design_md', 'html')`,
    ),
    check(
      "template_creation_intents_status_check",
      sql`${table.status} IN ('awaiting_extraction', 'ready_to_ingest', 'ingesting', 'completed', 'extraction_failed', 'ingestion_failed')`,
    ),
    check("template_creation_intents_attempts_check", sql`${table.ingestionAttempts} >= 0`),
    check(
      "template_creation_intents_idempotency_check",
      sql`char_length(${table.idempotencyKey}) BETWEEN 16 AND 100`,
    ),
  ],
);

export type TemplateRow = typeof templates.$inferSelect;
export type InsertTemplateRow = typeof templates.$inferInsert;
export type TemplateArtifactRow = typeof templateArtifacts.$inferSelect;
export type InsertTemplateArtifactRow = typeof templateArtifacts.$inferInsert;
export type TemplateCreationIntentRow = typeof templateCreationIntents.$inferSelect;
export type InsertTemplateCreationIntentRow = typeof templateCreationIntents.$inferInsert;
