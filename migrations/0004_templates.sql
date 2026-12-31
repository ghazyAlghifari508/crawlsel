CREATE TABLE "template_artifacts" (
	"id" text PRIMARY KEY NOT NULL,
	"template_id" text NOT NULL,
	"kind" text NOT NULL,
	"path" text DEFAULT '' NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_length" integer NOT NULL,
	"sha256" text NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"width" integer,
	"height" integer,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "template_artifacts_kind_check" CHECK ("template_artifacts"."kind" IN ('design_md', 'design_data', 'html_source', 'html_preview', 'html_package', 'asset', 'thumbnail', 'favicon')),
	CONSTRAINT "template_artifacts_status_check" CHECK ("template_artifacts"."status" IN ('pending', 'active', 'superseded', 'failed')),
	CONSTRAINT "template_artifacts_path_check" CHECK (("template_artifacts"."kind" = 'asset') = ("template_artifacts"."path" <> '')),
	CONSTRAINT "template_artifacts_byte_length_check" CHECK ("template_artifacts"."byte_length" > 0),
	CONSTRAINT "template_artifacts_sha256_check" CHECK ("template_artifacts"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "template_artifacts_version_check" CHECK ("template_artifacts"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"short_description" text,
	"description" text,
	"category" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"original_url" text,
	"author_name" text,
	"author_url" text,
	"license_id" text,
	"license_notes" text,
	"redistribution" text DEFAULT 'unverified' NOT NULL,
	"redistribution_note" text,
	"thumbnail_alt" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"source_scrape_id" text,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "templates_type_check" CHECK ("templates"."type" IN ('design_md', 'html')),
	CONSTRAINT "templates_status_check" CHECK ("templates"."status" IN ('draft', 'published', 'unpublished')),
	CONSTRAINT "templates_slug_check" CHECK ("templates"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("templates"."slug") <= 80),
	CONSTRAINT "templates_name_check" CHECK (char_length("templates"."name") BETWEEN 1 AND 120),
	CONSTRAINT "templates_tags_check" CHECK (cardinality("templates"."tags") <= 10),
	CONSTRAINT "templates_publication_check" CHECK ("templates"."status" <> 'published' OR (
        "templates"."published_at" IS NOT NULL AND "templates"."deleted_at" IS NULL
        AND "templates"."short_description" IS NOT NULL AND "templates"."category" IS NOT NULL
        AND "templates"."license_id" IS NOT NULL AND "templates"."redistribution" = 'permitted'
      ))
);
--> statement-breakpoint
ALTER TABLE "template_artifacts" ADD CONSTRAINT "template_artifacts_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_artifacts" ADD CONSTRAINT "template_artifacts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_source_scrape_id_scrapes_id_fk" FOREIGN KEY ("source_scrape_id") REFERENCES "public"."scrapes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "template_artifacts_storage_key_unique" ON "template_artifacts" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "template_artifacts_slot_version_unique" ON "template_artifacts" USING btree ("template_id","kind","path","version");--> statement-breakpoint
CREATE UNIQUE INDEX "template_artifacts_active_slot_unique" ON "template_artifacts" USING btree ("template_id","kind","path") WHERE "template_artifacts"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "templates_slug_unique" ON "templates" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "templates_catalog_idx" ON "templates" USING btree ("published_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "templates"."status" = 'published';--> statement-breakpoint
CREATE INDEX "templates_catalog_filter_idx" ON "templates" USING btree ("type","category","published_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "templates"."status" = 'published';--> statement-breakpoint
CREATE INDEX "templates_tags_idx" ON "templates" USING gin ("tags");