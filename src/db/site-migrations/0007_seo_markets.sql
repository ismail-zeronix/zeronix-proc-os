CREATE TABLE "site_ai_checks" (
	"id" serial PRIMARY KEY NOT NULL,
	"prompt_id" integer NOT NULL,
	"engine" text NOT NULL,
	"model" text DEFAULT '' NOT NULL,
	"checked_on" date NOT NULL,
	"mentioned" boolean DEFAULT false NOT NULL,
	"cited" boolean DEFAULT false NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_ai_prompts" (
	"id" serial PRIMARY KEY NOT NULL,
	"prompt" text NOT NULL,
	"market" text DEFAULT 'AE' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_keyword_ideas" (
	"id" serial PRIMARY KEY NOT NULL,
	"market" text DEFAULT 'AE' NOT NULL,
	"keyword" text NOT NULL,
	"seed" text DEFAULT '' NOT NULL,
	"cluster" text DEFAULT '' NOT NULL,
	"volume" integer,
	"competition" text,
	"competition_index" integer,
	"cpc_usd" real,
	"high_bid_usd" real,
	"trend" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"keyword_id" integer,
	"found_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_link_prospects" (
	"id" serial PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	"spam_score" integer DEFAULT 0 NOT NULL,
	"competitors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"links_to_us" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"found_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "site_keywords_keyword_uq";--> statement-breakpoint
ALTER TABLE "site_keywords" ADD COLUMN "market" text DEFAULT 'AE' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_ai_checks" ADD CONSTRAINT "site_ai_checks_prompt_id_site_ai_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."site_ai_prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_keyword_ideas" ADD CONSTRAINT "site_keyword_ideas_keyword_id_site_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."site_keywords"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_ai_checks_day_uq" ON "site_ai_checks" USING btree ("prompt_id","engine","checked_on");--> statement-breakpoint
CREATE INDEX "site_ai_checks_day_idx" ON "site_ai_checks" USING btree ("checked_on");--> statement-breakpoint
CREATE UNIQUE INDEX "site_keyword_ideas_uq" ON "site_keyword_ideas" USING btree ("market",lower("keyword"));--> statement-breakpoint
CREATE INDEX "site_keyword_ideas_status_idx" ON "site_keyword_ideas" USING btree ("market","status");--> statement-breakpoint
CREATE UNIQUE INDEX "site_link_prospects_domain_uq" ON "site_link_prospects" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "site_link_prospects_status_idx" ON "site_link_prospects" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "site_keywords_keyword_market_uq" ON "site_keywords" USING btree (lower("keyword"),"market");