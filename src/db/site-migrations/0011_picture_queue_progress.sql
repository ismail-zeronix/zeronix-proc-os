ALTER TABLE "site_picture_queue" ADD COLUMN "found" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_picture_queue" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_picture_queue" ADD COLUMN "queued_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "site_picture_queue" SET "queued_at" = "updated_at";--> statement-breakpoint
UPDATE "site_picture_queue" SET "error" = '' WHERE "status" = 'queued' AND "error" LIKE 'Paused %';
