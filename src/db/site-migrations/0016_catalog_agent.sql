ALTER TABLE "site_products" ADD COLUMN "sale_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "sale_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "price_locked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "price_locked_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "price_locked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "price_locked_by" integer;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "gtin" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "related_ids" integer[] DEFAULT '{}'::integer[] NOT NULL;