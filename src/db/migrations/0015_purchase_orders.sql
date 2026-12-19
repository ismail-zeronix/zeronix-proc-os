-- Purchase orders: what is ordered from a supplier, and which bill lines deliver it. Never in the books.
CREATE TABLE "purchase_order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"purchase_order_id" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"description" text NOT NULL,
	"qty" numeric(13, 3) NOT NULL,
	"unit_cost" numeric(18, 6) NOT NULL,
	"tax_code" text DEFAULT 'SR' NOT NULL,
	"item_id" integer
);
--> statement-breakpoint
ALTER TABLE "purchase_order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"currency" text DEFAULT '' NOT NULL,
	"number" text NOT NULL,
	"supplier_id" integer NOT NULL,
	"supplier_ref" text DEFAULT '' NOT NULL,
	"order_date" date NOT NULL,
	"expected_on" date,
	"terms_days" integer DEFAULT 0 NOT NULL,
	"deliver_to" text DEFAULT '' NOT NULL,
	"order_id" integer,
	"vat_pct" numeric(5, 2) DEFAULT 0 NOT NULL,
	"subtotal" numeric(15, 3) NOT NULL,
	"vat_amount" numeric(15, 3) DEFAULT 0 NOT NULL,
	"total" numeric(15, 3) NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"end_reason" text DEFAULT '' NOT NULL,
	"ended_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "purchase_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN "po_item_id" integer;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "purchase_order_id" integer;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_order_items_po_idx" ON "purchase_order_items" USING btree ("purchase_order_id","position");--> statement-breakpoint
CREATE INDEX "purchase_order_items_item_idx" ON "purchase_order_items" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_supplier_idx" ON "purchase_orders" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_order_idx" ON "purchase_orders" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders" USING btree ("organization_id","status","expected_on");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_orders_org_number_uq" ON "purchase_orders" USING btree ("organization_id","number");--> statement-breakpoint
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_po_item_id_purchase_order_items_id_fk" FOREIGN KEY ("po_item_id") REFERENCES "public"."purchase_order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_items_po_item_idx" ON "bill_items" USING btree ("po_item_id");--> statement-breakpoint
CREATE INDEX "bills_purchase_order_idx" ON "bills" USING btree ("purchase_order_id");--> statement-breakpoint
CREATE POLICY "org_isolation" ON "purchase_order_items" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "purchase_orders" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);
--> statement-breakpoint
CREATE TRIGGER doc_currency BEFORE INSERT ON "purchase_orders" FOR EACH ROW EXECUTE FUNCTION doc_currency();
--> statement-breakpoint
-- whoever has sales orders gets purchase orders with them: the packages, and the companies that were given one
UPDATE "platform_packages" SET "features" = array_append("features", 'po') WHERE 'orders' = ANY("features") AND NOT 'po' = ANY("features");
--> statement-breakpoint
UPDATE "org_access" SET "features" = array_append("features", 'po') WHERE 'orders' = ANY("features") AND NOT 'po' = ANY("features");
