CREATE TABLE "doc_drafts" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"user_id" integer NOT NULL,
	"doc_type" text NOT NULL,
	"doc_id" integer,
	"base_version" integer DEFAULT 0 NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "doc_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quote_items" ALTER COLUMN "qty" SET DATA TYPE numeric(12, 2);--> statement-breakpoint
ALTER TABLE "quote_items" ALTER COLUMN "qty" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "sales_order_items" ALTER COLUMN "qty" SET DATA TYPE numeric(12, 2);--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "credit_limit" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "list_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "discount_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "section" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_items" ADD COLUMN "list_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "quote_items" ADD COLUMN "discount_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "quote_items" ADD COLUMN "line_kind" text DEFAULT 'product' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "list_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "discount_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "line_kind" text DEFAULT 'product' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "section" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD CONSTRAINT "doc_drafts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_drafts" ADD CONSTRAINT "doc_drafts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "doc_drafts_user_idx" ON "doc_drafts" USING btree ("user_id","doc_type","doc_id");--> statement-breakpoint
CREATE POLICY "org_isolation" ON "doc_drafts" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);