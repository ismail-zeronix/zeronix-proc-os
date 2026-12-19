-- Drafts of new quotes, invoices and bills, saved while typing; and quantities with decimals on quotes and orders (12.5 m3), as invoices already have.
CREATE TABLE "doc_drafts" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"user_id" integer NOT NULL,
	"kind" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"total" numeric(15, 3) DEFAULT 0 NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "doc_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deal_items" ALTER COLUMN "qty" SET DATA TYPE numeric(13, 3);--> statement-breakpoint
ALTER TABLE "deal_items" ALTER COLUMN "qty" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "quote_items" ALTER COLUMN "qty" SET DATA TYPE numeric(13, 3);--> statement-breakpoint
ALTER TABLE "quote_items" ALTER COLUMN "qty" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "sales_order_items" ALTER COLUMN "qty" SET DATA TYPE numeric(13, 3);--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD CONSTRAINT "doc_drafts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD CONSTRAINT "doc_drafts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "doc_drafts_mine_idx" ON "doc_drafts" USING btree ("organization_id","user_id","kind");--> statement-breakpoint
CREATE POLICY "org_isolation" ON "doc_drafts" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);