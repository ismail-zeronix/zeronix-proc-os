CREATE TABLE "item_brands" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "item_brands" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "item_categories_name_uq";--> statement-breakpoint
ALTER TABLE "item_categories" ADD COLUMN "parent_id" integer;--> statement-breakpoint
ALTER TABLE "item_brands" ADD CONSTRAINT "item_brands_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "item_brands_name_uq" ON "item_brands" USING btree ("organization_id",lower("name"));--> statement-breakpoint
ALTER TABLE "item_categories" ADD CONSTRAINT "item_categories_parent_id_item_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."item_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_categories_parent_idx" ON "item_categories" USING btree ("parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "item_categories_name_uq" ON "item_categories" USING btree ("organization_id",coalesce("parent_id", 0),lower("name"));--> statement-breakpoint
CREATE POLICY "org_isolation" ON "item_brands" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
-- brands already typed on items become the first rows of the list (one per name, any case)
INSERT INTO "item_brands" ("organization_id", "name") SELECT DISTINCT ON ("organization_id", lower(trim("brand"))) "organization_id", trim("brand") FROM "items" WHERE trim("brand") <> '' ORDER BY "organization_id", lower(trim("brand")), trim("brand");
