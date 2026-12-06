ALTER TABLE "site_posts" ADD COLUMN "blog_category" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_posts" ADD COLUMN "topics" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "site_posts" ADD COLUMN "brands" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "site_posts" ADD COLUMN "takeaways" text[] DEFAULT '{}'::text[] NOT NULL;