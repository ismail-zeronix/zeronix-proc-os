-- The set-up wizard (/welcome): a new company starts "open"; the companies already here are set up.
ALTER TABLE "organizations" ADD COLUMN "setup_state" text DEFAULT 'open' NOT NULL;--> statement-breakpoint
UPDATE "organizations" SET "setup_state" = 'done';
