CREATE TABLE "site_backlinks" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"from_key" text NOT NULL,
	"key" text NOT NULL,
	"domain_from" text NOT NULL,
	"url_from" text NOT NULL,
	"url_to" text DEFAULT '' NOT NULL,
	"path_to" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"anchor" text DEFAULT '' NOT NULL,
	"type" text DEFAULT '' NOT NULL,
	"dofollow" boolean,
	"rel" text DEFAULT '' NOT NULL,
	"domain_rank" integer,
	"spam" integer,
	"broken" boolean DEFAULT false NOT NULL,
	"first_seen" date,
	"last_seen" date,
	"lost_on" date,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_seo_lookups" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"target" text NOT NULL,
	"market" text DEFAULT '' NOT NULL,
	"data" jsonb NOT NULL,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_seo_projects" ADD COLUMN "last_link_week" text;--> statement-breakpoint
ALTER TABLE "site_backlinks" ADD CONSTRAINT "site_backlinks_project_id_site_seo_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."site_seo_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_backlinks_key_uq" ON "site_backlinks" USING btree ("project_id","key");--> statement-breakpoint
CREATE INDEX "site_backlinks_domain_idx" ON "site_backlinks" USING btree ("project_id","domain_from");--> statement-breakpoint
CREATE INDEX "site_backlinks_from_idx" ON "site_backlinks" USING btree ("project_id","from_key");--> statement-breakpoint
CREATE UNIQUE INDEX "site_seo_lookups_target_uq" ON "site_seo_lookups" USING btree ("kind","target","market");--> statement-breakpoint
CREATE INDEX "site_seo_lookups_kind_idx" ON "site_seo_lookups" USING btree ("kind","created_at");--> statement-breakpoint
-- strengths move from DataForSEO's 0-1000 scale to its 0-100 one (its own formula), which is what is asked for from now on
UPDATE "site_link_prospects" SET "rank" = round((sin(least("rank", 1000) / 636.62) * 100)::numeric)::int WHERE "rank" > 0;--> statement-breakpoint
UPDATE "site_seo_audits" SET "data" = jsonb_set("data", '{rank}', to_jsonb(round((sin(least(("data"->>'rank')::numeric, 1000)::float8 / 636.62) * 100)::numeric)::int)) WHERE "kind" = 'links' AND jsonb_typeof("data"->'rank') = 'number';
