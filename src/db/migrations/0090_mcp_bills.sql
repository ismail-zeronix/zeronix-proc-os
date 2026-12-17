ALTER TABLE "bills" ADD COLUMN "round_off" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD COLUMN "shared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD COLUMN "upload_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD COLUMN "upload_until" timestamp with time zone;