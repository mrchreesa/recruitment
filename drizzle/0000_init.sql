CREATE TYPE "public"."activity_kind" AS ENUM('created', 'status_changed', 'assigned', 'follow_up_set', 'note_added', 'placement_added', 'cv_viewed', 'exported', 'erased', 'user_invited', 'user_removed', 'signed_in');--> statement-breakpoint
CREATE TYPE "public"."submission_status" AS ENUM('awaiting_payment', 'new', 'tried_calling', 'contacted', 'in_progress', 'placed', 'closed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."submission_type" AS ENUM('job_seeker', 'employer_brief', 'booking', 'contact', 'candidate_registration', 'employer_registration');--> statement-breakpoint
CREATE SEQUENCE "public"."ref_seq_booking" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."ref_seq_candidate_registration" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."ref_seq_contact" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."ref_seq_employer_brief" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."ref_seq_employer_registration" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."ref_seq_job_seeker" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid,
	"actor_id" text,
	"kind" "activity_kind" NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"blob_pathname" text NOT NULL,
	"original_name" text NOT NULL,
	"content_type" text,
	"size_bytes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_blob_pathname_unique" UNIQUE("blob_pathname")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" text NOT NULL,
	"type" "submission_type" NOT NULL,
	"status" "submission_status" NOT NULL,
	"assignee_id" text,
	"follow_up_at" timestamp with time zone,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"phone_normalised" text,
	"company" text,
	"location" text,
	"sector" text,
	"scheduled_for" timestamp with time zone,
	"meeting_type" text,
	"payload" jsonb NOT NULL,
	"labels" jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"consent_at" timestamp with time zone,
	"consent_text" text,
	"source_path" text,
	"referrer" text,
	"utm" jsonb,
	"ip_hash" text,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english'::regconfig,
        coalesce(name, '') || ' ' || coalesce(email, '') || ' ' || coalesce(phone, '') || ' ' ||
        coalesce(phone_normalised, '') || ' ' || coalesce(company, '') || ' ' || coalesce(ref, '') || ' ' ||
        coalesce(payload->>'message', '') || ' ' || coalesce(payload->>'experience', ''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submissions_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_submission_idx" ON "activity" USING btree ("submission_id","created_at");--> statement-breakpoint
CREATE INDEX "submissions_type_status_created_idx" ON "submissions" USING btree ("type","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "submissions_assignee_idx" ON "submissions" USING btree ("assignee_id");--> statement-breakpoint
CREATE INDEX "submissions_follow_up_idx" ON "submissions" USING btree ("follow_up_at");--> statement-breakpoint
CREATE INDEX "submissions_email_idx" ON "submissions" USING btree ("email");--> statement-breakpoint
CREATE INDEX "submissions_phone_idx" ON "submissions" USING btree ("phone_normalised");--> statement-breakpoint
CREATE INDEX "submissions_search_idx" ON "submissions" USING gin ("search");