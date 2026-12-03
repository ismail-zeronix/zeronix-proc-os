CREATE TABLE "strategy_files" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"item_id" integer NOT NULL,
	"kind" text DEFAULT 'file' NOT NULL,
	"name" text NOT NULL,
	"stored_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategy_files_stored_name_unique" UNIQUE("stored_name")
);
--> statement-breakpoint
ALTER TABLE "strategy_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD COLUMN "co_owners" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD COLUMN "reviewer_id" integer;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD COLUMN "notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "strategy_items" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "strategy_files" ADD CONSTRAINT "strategy_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_files" ADD CONSTRAINT "strategy_files_item_id_strategy_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_files" ADD CONSTRAINT "strategy_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strategy_files_item_idx" ON "strategy_files" USING btree ("item_id","created_at");--> statement-breakpoint
ALTER TABLE "strategy_items" ADD CONSTRAINT "strategy_items_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "org_isolation" ON "strategy_files" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
-- Strategy made simple (2026-12-03): plan › task › subtask. Nothing is deleted: dropped levels are archived.
-- 1. initiatives move from their objective up to its pillar
UPDATE "strategy_items" i SET "parent_id" = o."parent_id" FROM "strategy_items" o WHERE i."parent_id" = o."id" AND i."kind" = 'initiative' AND o."kind" = 'objective';--> statement-breakpoint
-- 2. the old fifth level becomes a list in its parent's notes, and is archived
UPDATE "strategy_items" t SET "notes" = trim(both E'\n' from t."notes" || E'\n' || s.lines) FROM (
  SELECT "parent_id", string_agg('- ' || "title" || CASE WHEN "status" = 'done' THEN ' (done)' ELSE '' END, E'\n' ORDER BY "position", "id") AS lines
  FROM "strategy_items" WHERE "kind" = 'subtask' AND "archived_at" IS NULL GROUP BY "parent_id"
) s WHERE t."id" = s."parent_id" AND t."kind" = 'task';--> statement-breakpoint
UPDATE "strategy_items" SET "archived_at" = now() WHERE "archived_at" IS NULL AND ("kind" = 'objective' OR ("kind" = 'subtask' AND "parent_id" IN (SELECT "id" FROM "strategy_items" WHERE "kind" = 'task')));--> statement-breakpoint
-- 3. the remaining levels take their new names
UPDATE "strategy_items" SET "kind" = CASE "kind" WHEN 'pillar' THEN 'plan' WHEN 'initiative' THEN 'task' WHEN 'task' THEN 'subtask' ELSE "kind" END WHERE "archived_at" IS NULL AND "kind" IN ('pillar', 'initiative', 'task');--> statement-breakpoint
-- 4. no more drafts: everything counts from now on
UPDATE "strategy_items" SET "status" = 'not_started' WHERE "status" = 'draft';--> statement-breakpoint
UPDATE "strategy_plans" SET "state" = 'active' WHERE "state" = 'draft';--> statement-breakpoint
-- 5. the template library: the twelve categories (lib/strategy/templates.ts adds the missing ones)
UPDATE "strategy_templates" SET "label" = CASE "key" WHEN 'weakness' THEN 'Weaknesses' WHEN 'suggestion' THEN 'Suggestions' WHEN 'service' THEN 'Service Development' ELSE "label" END WHERE "key" IN ('weakness', 'suggestion', 'service');--> statement-breakpoint
UPDATE "strategy_templates" SET "enabled" = false WHERE "key" IN ('decision', 'training', 'note', 'meeting', 'risk', 'vendor', 'launch');
