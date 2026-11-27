CREATE TYPE "public"."match_stage" AS ENUM('suggested', 'sent', 'interview', 'hired', 'not_taken');--> statement-breakpoint
ALTER TYPE "public"."activity_kind" ADD VALUE 'match_added' BEFORE 'cv_viewed';--> statement-breakpoint
ALTER TYPE "public"."activity_kind" ADD VALUE 'match_stage_changed' BEFORE 'cv_viewed';--> statement-breakpoint
ALTER TYPE "public"."activity_kind" ADD VALUE 'match_removed' BEFORE 'cv_viewed';--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employer_submission_id" uuid NOT NULL,
	"candidate_submission_id" uuid NOT NULL,
	"stage" "match_stage" DEFAULT 'suggested' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matches_pair_unique" UNIQUE("employer_submission_id","candidate_submission_id")
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"query" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_employer_submission_id_submissions_id_fk" FOREIGN KEY ("employer_submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_candidate_submission_id_submissions_id_fk" FOREIGN KEY ("candidate_submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "matches_candidate_idx" ON "matches" USING btree ("candidate_submission_id");--> statement-breakpoint
CREATE INDEX "saved_views_user_idx" ON "saved_views" USING btree ("user_id");