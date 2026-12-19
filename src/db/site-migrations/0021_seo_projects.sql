CREATE TABLE "site_seo_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"name" text NOT NULL,
	"brand_words" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"market" text DEFAULT 'AE' NOT NULL,
	"terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"competitors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"gsc_property" text DEFAULT '' NOT NULL,
	"gsc_imported_at" timestamp with time zone,
	"gsc_error" text DEFAULT '' NOT NULL,
	"gsc_backfilled" boolean DEFAULT false NOT NULL,
	"index_error" text DEFAULT '' NOT NULL,
	"auto_checks" boolean DEFAULT false NOT NULL,
	"last_rank_week" text,
	"last_ai_month" text,
	"last_audit_month" text,
	"links_at" timestamp with time zone,
	"gap" jsonb,
	"spend_month" text DEFAULT '' NOT NULL,
	"spend_usd" real DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- the shop's own website is project 1, with the property, competitors and last runs it had in Website › Settings
INSERT INTO "site_seo_projects" ("domain", "name", "brand_words", "competitors", "gsc_property", "gsc_imported_at", "gsc_error", "gsc_backfilled", "index_error", "auto_checks", "last_rank_week", "last_ai_month", "last_audit_month", "links_at", "gap", "spend_month", "spend_usd")
SELECT 'zeronixtech.com', 'Zeronix Technology', '["Zeronix"]'::jsonb, coalesce(d->'competitors', '[]'::jsonb), coalesce(g->>'property', ''), (g->>'lastImportAt')::timestamptz, coalesce(g->>'lastError', ''), coalesce((g->>'backfilled')::boolean, false), coalesce(x->>'error', ''), true, d->>'lastRankWeek', d->>'lastAiMonth', d->>'lastAuditMonth', (d->>'linksAt')::timestamptz, CASE WHEN jsonb_typeof(d->'gap') = 'object' THEN d->'gap' END, coalesce(d->'spend'->>'month', ''), coalesce((d->'spend'->>'usd')::real, 0)
FROM (SELECT (SELECT "value" FROM "site_settings" WHERE "key" = 'gsc') AS g, (SELECT "value" FROM "site_settings" WHERE "key" = 'dataforseo') AS d, (SELECT "value" FROM "site_settings" WHERE "key" = 'index_check') AS x) s;--> statement-breakpoint
DROP INDEX "site_keyword_ideas_uq";--> statement-breakpoint
DROP INDEX "site_keyword_ideas_status_idx";--> statement-breakpoint
DROP INDEX "site_keywords_keyword_market_uq";--> statement-breakpoint
DROP INDEX "site_keywords_cluster_idx";--> statement-breakpoint
DROP INDEX "site_keywords_status_idx";--> statement-breakpoint
DROP INDEX "site_link_prospects_domain_uq";--> statement-breakpoint
DROP INDEX "site_link_prospects_status_idx";--> statement-breakpoint
DROP INDEX "site_search_daily_page_idx";--> statement-breakpoint
DROP INDEX "site_search_daily_query_idx";--> statement-breakpoint
DROP INDEX "site_seo_audits_kind_idx";--> statement-breakpoint
ALTER TABLE "site_search_daily" DROP CONSTRAINT "site_search_daily_day_page_query_country_device_pk";--> statement-breakpoint
ALTER TABLE "site_page_index" DROP CONSTRAINT "site_page_index_pkey";--> statement-breakpoint
ALTER TABLE "site_ai_prompts" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_ai_prompts" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_keyword_ideas" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_keyword_ideas" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_keywords" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_keywords" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_link_prospects" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_link_prospects" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_page_index" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_page_index" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_search_daily" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_search_daily" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_seo_audits" ADD COLUMN "project_id" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_seo_audits" ALTER COLUMN "project_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "site_page_index" ADD CONSTRAINT "site_page_index_project_id_path_pk" PRIMARY KEY("project_id","path");--> statement-breakpoint
ALTER TABLE "site_search_daily" ADD CONSTRAINT "site_search_daily_project_id_day_page_query_country_device_pk" PRIMARY KEY("project_id","day","page","query","country","device");--> statement-breakpoint
CREATE UNIQUE INDEX "site_seo_projects_domain_uq" ON "site_seo_projects" USING btree ("domain");--> statement-breakpoint
CREATE UNIQUE INDEX "site_seo_projects_property_uq" ON "site_seo_projects" USING btree ("gsc_property") WHERE "site_seo_projects"."gsc_property" <> '';--> statement-breakpoint
ALTER TABLE "site_ai_prompts" ADD CONSTRAINT "site_ai_prompts_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_keyword_ideas" ADD CONSTRAINT "site_keyword_ideas_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_keywords" ADD CONSTRAINT "site_keywords_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_link_prospects" ADD CONSTRAINT "site_link_prospects_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_page_index" ADD CONSTRAINT "site_page_index_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_search_daily" ADD CONSTRAINT "site_search_daily_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_seo_audits" ADD CONSTRAINT "site_seo_audits_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_keyword_ideas_uq" ON "site_keyword_ideas" USING btree ("project_id","market",lower("keyword"));--> statement-breakpoint
CREATE INDEX "site_keyword_ideas_status_idx" ON "site_keyword_ideas" USING btree ("project_id","market","status");--> statement-breakpoint
CREATE UNIQUE INDEX "site_keywords_keyword_market_uq" ON "site_keywords" USING btree ("project_id",lower("keyword"),"market");--> statement-breakpoint
CREATE INDEX "site_keywords_cluster_idx" ON "site_keywords" USING btree ("project_id","cluster");--> statement-breakpoint
CREATE INDEX "site_keywords_status_idx" ON "site_keywords" USING btree ("project_id","status","planned_for");--> statement-breakpoint
CREATE UNIQUE INDEX "site_link_prospects_domain_uq" ON "site_link_prospects" USING btree ("project_id","domain");--> statement-breakpoint
CREATE INDEX "site_link_prospects_status_idx" ON "site_link_prospects" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "site_search_daily_page_idx" ON "site_search_daily" USING btree ("project_id","page","day");--> statement-breakpoint
CREATE INDEX "site_search_daily_query_idx" ON "site_search_daily" USING btree ("project_id","query","day");--> statement-breakpoint
CREATE INDEX "site_seo_audits_kind_idx" ON "site_seo_audits" USING btree ("project_id","kind","created_at");
