ALTER TYPE "public"."activity_kind" ADD VALUE 'categories_updated';--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "categories" integer[];