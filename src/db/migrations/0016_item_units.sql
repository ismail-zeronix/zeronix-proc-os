ALTER TABLE "bill_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_note_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_note_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "debit_note_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "debit_note_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "barcode" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "units" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "unit_per" numeric(13, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "items_barcode_uq" ON "items" USING btree ("organization_id","barcode") WHERE "items"."barcode" <> '';--> statement-breakpoint
CREATE INDEX "items_units_idx" ON "items" USING gin ("units" jsonb_path_ops);