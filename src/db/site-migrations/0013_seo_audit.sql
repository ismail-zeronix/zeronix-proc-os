CREATE TABLE "site_page_index" (
	"path" text PRIMARY KEY NOT NULL,
	"indexed" boolean DEFAULT false NOT NULL,
	"coverage" text DEFAULT '' NOT NULL,
	"last_crawl" timestamp with time zone,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_rank_tasks" (
	"task_id" text PRIMARY KEY NOT NULL,
	"keyword_id" integer NOT NULL,
	"checked_on" date NOT NULL,
	"posted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tried_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "site_seo_audits" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"target" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"task_id" text DEFAULT '' NOT NULL,
	"score" real,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "site_keyword_ranks" ADD COLUMN "questions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "site_keyword_ranks" ADD COLUMN "features" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "site_keyword_ranks" ADD COLUMN "ai_overview" jsonb;--> statement-breakpoint
ALTER TABLE "site_keywords" ADD COLUMN "tracked" boolean;--> statement-breakpoint
ALTER TABLE "site_rank_tasks" ADD CONSTRAINT "site_rank_tasks_keyword_id_site_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."site_keywords"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_rank_tasks_tried_idx" ON "site_rank_tasks" USING btree ("tried_at");--> statement-breakpoint
CREATE INDEX "site_seo_audits_kind_idx" ON "site_seo_audits" USING btree ("kind","created_at");