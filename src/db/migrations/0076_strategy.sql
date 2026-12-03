CREATE TABLE "strategy_check_ins" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"item_id" integer NOT NULL,
	"week" date NOT NULL,
	"state" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"user_id" integer,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_check_ins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"plan_id" integer,
	"type" text NOT NULL,
	"external_id" text,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"impact" text,
	"confidence" text,
	"source" text DEFAULT '' NOT NULL,
	"private" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"decision_note" text DEFAULT '' NOT NULL,
	"converted_item_id" integer,
	"author_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"plan_id" integer,
	"item_id" integer,
	"entry_id" integer,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"user_id" integer,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_imports" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"plan_key" text NOT NULL,
	"file_hash" text NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"user_id" integer,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"plan_id" integer NOT NULL,
	"parent_id" integer,
	"kind" text NOT NULL,
	"external_id" text,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"acceptance" text DEFAULT '' NOT NULL,
	"budget_aed" numeric(14, 2),
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"owner_id" integer,
	"owner_role_key" text DEFAULT '' NOT NULL,
	"contributors" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"planned_month" date,
	"due_date" date,
	"weight" integer DEFAULT 1 NOT NULL,
	"focus_quarter" text,
	"status" text DEFAULT 'not_started' NOT NULL,
	"status_reason" text DEFAULT '' NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" integer,
	"source_entry_id" integer,
	"edited_at" timestamp with time zone,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategy_items_weight_ck" CHECK (weight > 0)
);
--> statement-breakpoint
ALTER TABLE "strategy_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_metrics" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"plan_id" integer,
	"item_id" integer,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"unit" text DEFAULT '' NOT NULL,
	"kind" text DEFAULT 'lag' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"period" text DEFAULT 'month' NOT NULL,
	"baseline" numeric(16, 2),
	"target" numeric(16, 2),
	"direction" text DEFAULT 'up' NOT NULL,
	"owner_id" integer,
	"notes" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_metrics" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"period" text DEFAULT 'year' NOT NULL,
	"start_on" date NOT NULL,
	"end_on" date NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "strategy_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"key" text NOT NULL,
	"group" text DEFAULT 'custom' NOT NULL,
	"label" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"default_tasks" text[] DEFAULT '{}'::text[] NOT NULL,
	"scored" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "strategy_check_ins" ADD CONSTRAINT "strategy_check_ins_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_check_ins" ADD CONSTRAINT "strategy_check_ins_item_id_strategy_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_check_ins" ADD CONSTRAINT "strategy_check_ins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_entries" ADD CONSTRAINT "strategy_entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_entries" ADD CONSTRAINT "strategy_entries_plan_id_strategy_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."strategy_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_entries" ADD CONSTRAINT "strategy_entries_converted_item_id_strategy_items_id_fk" FOREIGN KEY ("converted_item_id") REFERENCES "public"."strategy_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_entries" ADD CONSTRAINT "strategy_entries_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_events" ADD CONSTRAINT "strategy_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_events" ADD CONSTRAINT "strategy_events_plan_id_strategy_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."strategy_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_events" ADD CONSTRAINT "strategy_events_item_id_strategy_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_events" ADD CONSTRAINT "strategy_events_entry_id_strategy_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."strategy_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_events" ADD CONSTRAINT "strategy_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_imports" ADD CONSTRAINT "strategy_imports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_imports" ADD CONSTRAINT "strategy_imports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_plan_id_strategy_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."strategy_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_parent_id_strategy_items_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."strategy_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_metrics" ADD CONSTRAINT "strategy_metrics_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_metrics" ADD CONSTRAINT "strategy_metrics_plan_id_strategy_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."strategy_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_metrics" ADD CONSTRAINT "strategy_metrics_item_id_strategy_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_metrics" ADD CONSTRAINT "strategy_metrics_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_plans" ADD CONSTRAINT "strategy_plans_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_plans" ADD CONSTRAINT "strategy_plans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_templates" ADD CONSTRAINT "strategy_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_check_ins_item_week_uq" ON "strategy_check_ins" USING btree ("item_id","week");--> statement-breakpoint
CREATE INDEX "strategy_check_ins_week_idx" ON "strategy_check_ins" USING btree ("week");--> statement-breakpoint
CREATE INDEX "strategy_entries_status_idx" ON "strategy_entries" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_entries_external_uq" ON "strategy_entries" USING btree ("organization_id","external_id") WHERE external_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "strategy_events_item_idx" ON "strategy_events" USING btree ("item_id","at");--> statement-breakpoint
CREATE INDEX "strategy_events_entry_idx" ON "strategy_events" USING btree ("entry_id","at");--> statement-breakpoint
CREATE INDEX "strategy_events_plan_idx" ON "strategy_events" USING btree ("plan_id","at");--> statement-breakpoint
CREATE INDEX "strategy_items_tree_idx" ON "strategy_items" USING btree ("plan_id","parent_id","position");--> statement-breakpoint
CREATE INDEX "strategy_items_owner_idx" ON "strategy_items" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_items_external_uq" ON "strategy_items" USING btree ("plan_id","external_id") WHERE external_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_metrics_key_uq" ON "strategy_metrics" USING btree ("organization_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_plans_key_uq" ON "strategy_plans" USING btree ("organization_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_templates_key_uq" ON "strategy_templates" USING btree ("organization_id","key");--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_check_ins" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_entries" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_events" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_imports" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_items" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_metrics" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_plans" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_templates" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);