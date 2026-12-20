ALTER TABLE "scrape_artifact_deletions" DROP CONSTRAINT "scrape_artifact_deletions_artifact_id_scrape_artifacts_id_fk";
--> statement-breakpoint
ALTER TABLE "scrape_artifact_deletions" ALTER COLUMN "artifact_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "scrape_artifact_deletions" ADD CONSTRAINT "scrape_artifact_deletions_artifact_id_scrape_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."scrape_artifacts"("id") ON DELETE set null ON UPDATE no action;