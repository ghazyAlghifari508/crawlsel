CREATE TABLE "template_creation_intents" (
	"id" text PRIMARY KEY NOT NULL,
	"created_by" text,
	"source" text NOT NULL,
	"template_type" text NOT NULL,
	"source_url" text NOT NULL,
	"source_hostname" text NOT NULL,
	"scrape_id" text,
	"template_id" text,
	"status" text DEFAULT 'awaiting_extraction' NOT NULL,
	"rights_confirmed" boolean DEFAULT false NOT NULL,
	"rights_confirmed_at" timestamp with time zone,
	"idempotency_key" text NOT NULL,
	"ingestion_token" text,
	"ingestion_lease_expires_at" timestamp with time zone,
	"ingestion_attempts" integer DEFAULT 0 NOT NULL,
	"failure_code" text,
	"failure_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "template_creation_intents_source_check" CHECK ("template_creation_intents"."source" IN ('import', 'extract')),
	CONSTRAINT "template_creation_intents_type_check" CHECK ("template_creation_intents"."template_type" IN ('design_md', 'html')),
	CONSTRAINT "template_creation_intents_status_check" CHECK ("template_creation_intents"."status" IN ('awaiting_extraction', 'ready_to_ingest', 'ingesting', 'completed', 'extraction_failed', 'ingestion_failed')),
	CONSTRAINT "template_creation_intents_attempts_check" CHECK ("template_creation_intents"."ingestion_attempts" >= 0),
	CONSTRAINT "template_creation_intents_idempotency_check" CHECK (char_length("template_creation_intents"."idempotency_key") BETWEEN 16 AND 100)
);
--> statement-breakpoint
ALTER TABLE "template_creation_intents" ADD CONSTRAINT "template_creation_intents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_creation_intents" ADD CONSTRAINT "template_creation_intents_scrape_id_scrapes_id_fk" FOREIGN KEY ("scrape_id") REFERENCES "public"."scrapes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_creation_intents" ADD CONSTRAINT "template_creation_intents_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "template_creation_intents_creator_idem_unique" ON "template_creation_intents" USING btree ("created_by","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "template_creation_intents_extract_scrape_unique" ON "template_creation_intents" USING btree ("scrape_id") WHERE "template_creation_intents"."scrape_id" IS NOT NULL AND "template_creation_intents"."source" = 'extract';--> statement-breakpoint
CREATE INDEX "template_creation_intents_active_idx" ON "template_creation_intents" USING btree ("status","ingestion_lease_expires_at","created_at");--> statement-breakpoint
CREATE INDEX "template_creation_intents_creator_created_idx" ON "template_creation_intents" USING btree ("created_by","created_at");