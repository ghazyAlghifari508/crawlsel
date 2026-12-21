CREATE TABLE "admin_audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_user_id" text,
	"actor_email" text NOT NULL,
	"target_user_id" text,
	"action" text NOT NULL,
	"idempotency_key" text,
	"credit_delta" integer,
	"reason" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "billing_periods" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"plan" text NOT NULL,
	"status" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"anchor_day" integer NOT NULL,
	"price_idr_snapshot" integer NOT NULL,
	"allocated_credits" integer NOT NULL,
	"concurrent_jobs_limit" integer NOT NULL,
	"max_pages_per_crawl" integer NOT NULL,
	"credits_used" integer DEFAULT 0 NOT NULL,
	"credits_reserved" integer DEFAULT 0 NOT NULL,
	"credits_adjusted" integer DEFAULT 0 NOT NULL,
	"allocation_granted_at" timestamp with time zone,
	"payment_order_id" text,
	"superseded_by_period_id" text,
	"operation_idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_periods_window_check" CHECK ("billing_periods"."period_end" > "billing_periods"."period_start"),
	CONSTRAINT "billing_periods_anchor_day_check" CHECK ("billing_periods"."anchor_day" BETWEEN 1 AND 31),
	CONSTRAINT "billing_periods_price_check" CHECK ("billing_periods"."price_idr_snapshot" >= 0),
	CONSTRAINT "billing_periods_allocated_check" CHECK ("billing_periods"."allocated_credits" >= 0),
	CONSTRAINT "billing_periods_concurrency_check" CHECK ("billing_periods"."concurrent_jobs_limit" >= 1),
	CONSTRAINT "billing_periods_max_pages_check" CHECK ("billing_periods"."max_pages_per_crawl" >= 1),
	CONSTRAINT "billing_periods_balances_check" CHECK ("billing_periods"."credits_used" >= 0 AND "billing_periods"."credits_reserved" >= 0 AND ("billing_periods"."allocated_credits" + "billing_periods"."credits_adjusted" - "billing_periods"."credits_used" - "billing_periods"."credits_reserved") >= 0)
);
--> statement-breakpoint
CREATE TABLE "credit_ledger_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"operation_key" text NOT NULL,
	"user_id" text NOT NULL,
	"billing_period_id" text NOT NULL,
	"credit_operation_id" text,
	"payment_order_id" text,
	"admin_audit_id" text,
	"entry_type" text NOT NULL,
	"amount" integer NOT NULL,
	"available_delta" integer NOT NULL,
	"reserved_delta" integer NOT NULL,
	"consumed_delta" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_ledger_entries_conservation_check" CHECK ("credit_ledger_entries"."amount" > 0 AND (
        ("credit_ledger_entries"."entry_type" = 'allocation' AND "credit_ledger_entries"."available_delta" = "credit_ledger_entries"."amount" AND "credit_ledger_entries"."reserved_delta" = 0 AND "credit_ledger_entries"."consumed_delta" = 0)
        OR ("credit_ledger_entries"."entry_type" = 'reservation' AND "credit_ledger_entries"."available_delta" = -"credit_ledger_entries"."amount" AND "credit_ledger_entries"."reserved_delta" = "credit_ledger_entries"."amount" AND "credit_ledger_entries"."consumed_delta" = 0)
        OR ("credit_ledger_entries"."entry_type" = 'consumption' AND "credit_ledger_entries"."available_delta" = 0 AND "credit_ledger_entries"."reserved_delta" = -"credit_ledger_entries"."amount" AND "credit_ledger_entries"."consumed_delta" = "credit_ledger_entries"."amount")
        OR ("credit_ledger_entries"."entry_type" = 'release' AND "credit_ledger_entries"."available_delta" = "credit_ledger_entries"."amount" AND "credit_ledger_entries"."reserved_delta" = -"credit_ledger_entries"."amount" AND "credit_ledger_entries"."consumed_delta" = 0)
        OR ("credit_ledger_entries"."entry_type" = 'admin_adjustment' AND abs("credit_ledger_entries"."available_delta") = "credit_ledger_entries"."amount" AND "credit_ledger_entries"."available_delta" <> 0 AND "credit_ledger_entries"."reserved_delta" = 0 AND "credit_ledger_entries"."consumed_delta" = 0)
      ))
);
--> statement-breakpoint
CREATE TABLE "credit_operations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"billing_period_id" text NOT NULL,
	"scrape_id" text,
	"scrape_reference" text NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'reserved' NOT NULL,
	"idempotency_key" text NOT NULL,
	"reserved_credits" integer NOT NULL,
	"settled_credits" integer,
	"measured_units" integer,
	"settlement_reason" text,
	"reserved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_operations_bounds_check" CHECK ("credit_operations"."reserved_credits" > 0 AND ("credit_operations"."settled_credits" IS NULL OR ("credit_operations"."settled_credits" >= 0 AND "credit_operations"."settled_credits" <= "credit_operations"."reserved_credits")))
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" text PRIMARY KEY NOT NULL,
	"payment_order_id" text NOT NULL,
	"order_id" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"source" text NOT NULL,
	"provider_transaction_id" text,
	"provider_status" text NOT NULL,
	"fraud_status" text,
	"status_code" text,
	"gross_amount_raw" text,
	"signature_verified" boolean DEFAULT false NOT NULL,
	"outcome" text NOT NULL,
	"payload_digest" text NOT NULL,
	"safe_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"user_id" text NOT NULL,
	"target_plan" text NOT NULL,
	"purchase_kind" text NOT NULL,
	"amount_idr" integer NOT NULL,
	"currency" text DEFAULT 'IDR' NOT NULL,
	"credits_snapshot" integer NOT NULL,
	"concurrent_jobs_snapshot" integer NOT NULL,
	"max_pages_snapshot" integer NOT NULL,
	"status" text DEFAULT 'creating_payment' NOT NULL,
	"snap_token" text,
	"redirect_url" text,
	"provider_transaction_id" text,
	"provider_payment_type" text,
	"provider_transaction_status" text,
	"provider_fraud_status" text,
	"provider_status_code" text,
	"activated_period_id" text,
	"reconciliation_status" text DEFAULT 'not_required' NOT NULL,
	"reconciliation_note" text,
	"idempotency_key" text,
	"expires_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_orders_amount_check" CHECK ("payment_orders"."amount_idr" > 0 AND "payment_orders"."currency" = 'IDR'),
	CONSTRAINT "payment_orders_credits_check" CHECK ("payment_orders"."credits_snapshot" > 0),
	CONSTRAINT "payment_orders_concurrency_check" CHECK ("payment_orders"."concurrent_jobs_snapshot" >= 1),
	CONSTRAINT "payment_orders_pages_check" CHECK ("payment_orders"."max_pages_snapshot" >= 1)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_periods" ADD CONSTRAINT "billing_periods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_billing_period_id_billing_periods_id_fk" FOREIGN KEY ("billing_period_id") REFERENCES "public"."billing_periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_entries_credit_operation_id_credit_operations_id_fk" FOREIGN KEY ("credit_operation_id") REFERENCES "public"."credit_operations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_operations" ADD CONSTRAINT "credit_operations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_operations" ADD CONSTRAINT "credit_operations_billing_period_id_billing_periods_id_fk" FOREIGN KEY ("billing_period_id") REFERENCES "public"."billing_periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_operations" ADD CONSTRAINT "credit_operations_scrape_id_scrapes_id_fk" FOREIGN KEY ("scrape_id") REFERENCES "public"."scrapes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_payment_order_id_payment_orders_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "public"."payment_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_activated_period_id_billing_periods_id_fk" FOREIGN KEY ("activated_period_id") REFERENCES "public"."billing_periods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_audit_logs_actor_action_idem_unique" ON "admin_audit_logs" USING btree ("actor_user_id","action","idempotency_key") WHERE "admin_audit_logs"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_created_idx" ON "admin_audit_logs" USING btree ("target_user_id","created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_created_idx" ON "admin_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "billing_periods_op_idem_unique" ON "billing_periods" USING btree ("operation_idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "billing_periods_active_user_unique" ON "billing_periods" USING btree ("user_id") WHERE "billing_periods"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "billing_periods_scheduled_user_unique" ON "billing_periods" USING btree ("user_id") WHERE "billing_periods"."status" = 'scheduled';--> statement-breakpoint
CREATE INDEX "billing_periods_user_created_idx" ON "billing_periods" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "billing_periods_status_end_idx" ON "billing_periods" USING btree ("status","period_end");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_ledger_entries_op_key_unique" ON "credit_ledger_entries" USING btree ("operation_key");--> statement-breakpoint
CREATE INDEX "credit_ledger_entries_user_created_idx" ON "credit_ledger_entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "credit_ledger_entries_period_idx" ON "credit_ledger_entries" USING btree ("billing_period_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_operations_user_idem_unique" ON "credit_operations" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_operations_active_scrape_unique" ON "credit_operations" USING btree ("scrape_id") WHERE "credit_operations"."status" = 'reserved' AND "credit_operations"."scrape_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "credit_operations_period_idx" ON "credit_operations" USING btree ("billing_period_id","status");--> statement-breakpoint
CREATE INDEX "credit_operations_scrape_idx" ON "credit_operations" USING btree ("scrape_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_events_dedupe_key_unique" ON "payment_events" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "payment_events_order_created_idx" ON "payment_events" USING btree ("payment_order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_order_id_unique" ON "payment_orders" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_user_idem_unique" ON "payment_orders" USING btree ("user_id","idempotency_key") WHERE "payment_orders"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_active_checkout_unique" ON "payment_orders" USING btree ("user_id") WHERE "payment_orders"."status" IN ('creating_payment', 'pending');--> statement-breakpoint
CREATE INDEX "payment_orders_user_created_idx" ON "payment_orders" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_orders_status_created_idx" ON "payment_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "payment_orders_reconcile_idx" ON "payment_orders" USING btree ("reconciliation_status","created_at");--> statement-breakpoint
INSERT INTO "billing_periods" (
	"id",
	"user_id",
	"plan",
	"status",
	"period_start",
	"period_end",
	"anchor_day",
	"price_idr_snapshot",
	"allocated_credits",
	"concurrent_jobs_limit",
	"max_pages_per_crawl",
	"credits_used",
	"credits_reserved",
	"credits_adjusted",
	"allocation_granted_at",
	"operation_idempotency_key"
)
SELECT
	gen_random_uuid()::text,
	u."id",
	'free',
	'active',
	now(),
	((now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC',
	EXTRACT(DAY FROM (now() AT TIME ZONE 'UTC'))::integer,
	0,
	50,
	1,
	10,
	0,
	0,
	0,
	now(),
	'initial_free:' || u."id"
FROM "users" u
WHERE NOT EXISTS (
	SELECT 1 FROM "billing_periods" bp WHERE bp."user_id" = u."id"
)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "credit_ledger_entries" (
	"id",
	"operation_key",
	"user_id",
	"billing_period_id",
	"entry_type",
	"amount",
	"available_delta",
	"reserved_delta",
	"consumed_delta",
	"reason"
)
SELECT
	gen_random_uuid()::text,
	'alloc:initial_free:' || bp."user_id",
	bp."user_id",
	bp."id",
	'allocation',
	50,
	50,
	0,
	0,
	'Initial Free monthly credit allocation (existing-user migration)'
FROM "billing_periods" bp
WHERE bp."operation_idempotency_key" = 'initial_free:' || bp."user_id"
ON CONFLICT DO NOTHING;