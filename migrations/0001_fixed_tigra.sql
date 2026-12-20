CREATE TABLE "rate_limits" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"action" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rate_limits_count_check" CHECK ("rate_limits"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "scrape_artifact_deletions" (
	"id" text PRIMARY KEY NOT NULL,
	"artifact_id" text NOT NULL,
	"scrape_id" text NOT NULL,
	"user_id" text NOT NULL,
	"storage_key" text NOT NULL,
	"reason" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "scrape_artifact_deletions_artifact_unique" UNIQUE("artifact_id"),
	CONSTRAINT "scrape_artifact_deletions_attempts_check" CHECK ("scrape_artifact_deletions"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "scrape_artifacts" (
	"id" text PRIMARY KEY NOT NULL,
	"scrape_id" text NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_length" integer NOT NULL,
	"sha256" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "scrape_artifacts_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "scrape_artifacts_id_user_id_unique" UNIQUE("id","user_id"),
	CONSTRAINT "scrape_artifacts_byte_length_check" CHECK ("scrape_artifacts"."byte_length" > 0),
	CONSTRAINT "scrape_artifacts_sha256_check" CHECK ("scrape_artifacts"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "scrape_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"scrape_id" text NOT NULL,
	"user_id" text NOT NULL,
	"version" integer NOT NULL,
	"design_md" text NOT NULL,
	"model_version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scrape_documents_version_check" CHECK ("scrape_documents"."version" > 0),
	CONSTRAINT "scrape_documents_size_check" CHECK (octet_length("scrape_documents"."design_md") BETWEEN 1 AND 2000000)
);
--> statement-breakpoint
CREATE TABLE "scrape_images" (
	"id" text PRIMARY KEY NOT NULL,
	"scrape_id" text NOT NULL,
	"user_id" text NOT NULL,
	"url" text NOT NULL,
	"page_url" text NOT NULL,
	"artifact_id" text,
	"failure_code" text,
	"http_status" integer,
	"format" text,
	"width" integer,
	"height" integer,
	"classification" text,
	"evidence" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scrape_images_dimensions_check" CHECK (("scrape_images"."width" IS NULL OR "scrape_images"."width" > 0) AND ("scrape_images"."height" IS NULL OR "scrape_images"."height" > 0))
);
--> statement-breakpoint
CREATE TABLE "scrape_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"scrape_id" text NOT NULL,
	"user_id" text NOT NULL,
	"url" text NOT NULL,
	"parent_url" text,
	"depth" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"title" text,
	"http_status" integer,
	"content" jsonb,
	"error" text,
	"failure_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scrape_pages_depth_check" CHECK ("scrape_pages"."depth" >= 0)
);
--> statement-breakpoint
CREATE TABLE "scrapes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"source_url" text NOT NULL,
	"domain" text NOT NULL,
	"title" text,
	"mode" text DEFAULT 'design' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"request" jsonb,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"job_token" text,
	"lease_expires_at" timestamp with time zone,
	"job_attempts" integer DEFAULT 0 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scrapes_id_user_id_unique" UNIQUE("id","user_id"),
	CONSTRAINT "scrapes_job_attempts_check" CHECK ("scrapes"."job_attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "rate_limits" ADD CONSTRAINT "rate_limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_artifact_deletions" ADD CONSTRAINT "scrape_artifact_deletions_artifact_id_scrape_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."scrape_artifacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_artifacts" ADD CONSTRAINT "scrape_artifacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_artifacts" ADD CONSTRAINT "scrape_artifacts_scrape_owner_fk" FOREIGN KEY ("scrape_id","user_id") REFERENCES "public"."scrapes"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_documents" ADD CONSTRAINT "scrape_documents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_documents" ADD CONSTRAINT "scrape_documents_scrape_owner_fk" FOREIGN KEY ("scrape_id","user_id") REFERENCES "public"."scrapes"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_images" ADD CONSTRAINT "scrape_images_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_images" ADD CONSTRAINT "scrape_images_artifact_id_scrape_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."scrape_artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_images" ADD CONSTRAINT "scrape_images_scrape_owner_fk" FOREIGN KEY ("scrape_id","user_id") REFERENCES "public"."scrapes"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_pages" ADD CONSTRAINT "scrape_pages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrape_pages" ADD CONSTRAINT "scrape_pages_scrape_owner_fk" FOREIGN KEY ("scrape_id","user_id") REFERENCES "public"."scrapes"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scrapes" ADD CONSTRAINT "scrapes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rate_limits_owner_action_window_idx" ON "rate_limits" USING btree ("user_id","action","window_start");--> statement-breakpoint
CREATE INDEX "scrape_artifact_deletions_state_idx" ON "scrape_artifact_deletions" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX "scrape_artifact_deletions_owner_idx" ON "scrape_artifact_deletions" USING btree ("user_id","scrape_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scrape_artifacts_scrape_kind_sha_idx" ON "scrape_artifacts" USING btree ("scrape_id","kind","sha256");--> statement-breakpoint
CREATE INDEX "scrape_artifacts_owner_scope_idx" ON "scrape_artifacts" USING btree ("user_id","scrape_id","kind");--> statement-breakpoint
CREATE INDEX "scrape_artifacts_pending_idx" ON "scrape_artifacts" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "scrape_documents_owner_version_idx" ON "scrape_documents" USING btree ("scrape_id","version");--> statement-breakpoint
CREATE INDEX "scrape_documents_scrape_created_idx" ON "scrape_documents" USING btree ("scrape_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "scrape_images_owner_url_idx" ON "scrape_images" USING btree ("user_id","scrape_id","url");--> statement-breakpoint
CREATE INDEX "scrape_images_scrape_id_idx" ON "scrape_images" USING btree ("scrape_id");--> statement-breakpoint
CREATE INDEX "scrape_images_artifact_id_idx" ON "scrape_images" USING btree ("artifact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scrape_pages_owner_url_idx" ON "scrape_pages" USING btree ("user_id","scrape_id","url");--> statement-breakpoint
CREATE INDEX "scrape_pages_scrape_id_idx" ON "scrape_pages" USING btree ("scrape_id");--> statement-breakpoint
CREATE INDEX "scrapes_user_id_idx" ON "scrapes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "scrapes_queue_idx" ON "scrapes" USING btree ("status","lease_expires_at","created_at");