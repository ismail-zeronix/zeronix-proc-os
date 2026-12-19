CREATE TABLE "site_ai_search_daily" (
	"project_id" integer NOT NULL,
	"day" date NOT NULL,
	"page" text NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"device" text DEFAULT '' NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "site_ai_search_daily_project_id_day_page_country_device_pk" PRIMARY KEY("project_id","day","page","country","device")
);
--> statement-breakpoint
CREATE TABLE "site_seo_calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer,
	"kind" text NOT NULL,
	"path" text NOT NULL,
	"key" text NOT NULL,
	"day" date NOT NULL,
	"status" text NOT NULL,
	"estimate_usd" real DEFAULT 0 NOT NULL,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_seo_projects" ADD COLUMN "ai_search_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_seo_projects" ADD COLUMN "bing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_seo_projects" ADD COLUMN "bing_error" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_ai_search_daily" ADD CONSTRAINT "site_ai_search_daily_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_seo_calls" ADD CONSTRAINT "site_seo_calls_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_seo_calls_key_idx" ON "site_seo_calls" USING btree ("key","created_at");--> statement-breakpoint
CREATE INDEX "site_seo_calls_day_idx" ON "site_seo_calls" USING btree ("day");--> statement-breakpoint
CREATE INDEX "site_seo_calls_at_idx" ON "site_seo_calls" USING btree ("created_at");