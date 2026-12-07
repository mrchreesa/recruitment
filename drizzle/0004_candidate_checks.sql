ALTER TYPE "public"."activity_kind" ADD VALUE 'check_updated' BEFORE 'cv_viewed';--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "cv_received_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "right_to_work_at" timestamp with time zone;