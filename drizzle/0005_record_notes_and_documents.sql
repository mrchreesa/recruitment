ALTER TYPE "public"."activity_kind" ADD VALUE 'note_edited';--> statement-breakpoint
ALTER TYPE "public"."activity_kind" ADD VALUE 'section_updated';--> statement-breakpoint
ALTER TYPE "public"."activity_kind" ADD VALUE 'document_added';--> statement-breakpoint
CREATE TABLE "record_notes" (
	"submission_id" uuid PRIMARY KEY NOT NULL,
	"right_to_work" text DEFAULT '' NOT NULL,
	"support" text DEFAULT '' NOT NULL,
	"expectations" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "is_cv" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "record_notes" ADD CONSTRAINT "record_notes_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;