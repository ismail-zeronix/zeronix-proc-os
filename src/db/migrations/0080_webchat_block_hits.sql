ALTER TABLE "web_blocks" ADD COLUMN "hits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "web_blocks" ADD COLUMN "last_hit_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "web_blocks" ADD COLUMN "last_device" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "web_blocks" ADD COLUMN "last_page" text DEFAULT '' NOT NULL;