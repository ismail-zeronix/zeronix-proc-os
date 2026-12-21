ALTER TABLE "bill_items" ADD COLUMN "invoice_item_id" integer;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "supply" text DEFAULT 'stock' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "checked_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "checked_by" integer;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "aliases" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD COLUMN "invoice_item_id" integer;--> statement-breakpoint
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_invoice_item_id_invoice_items_id_fk" FOREIGN KEY ("invoice_item_id") REFERENCES "public"."invoice_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_checked_by_users_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_invoice_item_id_invoice_items_id_fk" FOREIGN KEY ("invoice_item_id") REFERENCES "public"."invoice_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_items_invoice_item_idx" ON "bill_items" USING btree ("invoice_item_id");--> statement-breakpoint
CREATE INDEX "purchase_order_items_invoice_item_idx" ON "purchase_order_items" USING btree ("invoice_item_id");--> statement-breakpoint
-- lines of goods that are not kept in stock were bought for their sale
UPDATE "invoice_items" ii SET "supply" = 'buy' FROM "items" i WHERE i.id = ii.item_id AND i.kind = 'goods' AND NOT i.track_stock;
--> statement-breakpoint
-- how a sale line is supplied, whatever wrote it (new invoice, from an order, a correction, an import): goods not kept
-- in stock are bought for their sale; a line typed by hand is too, for a company that sells before it buys; a service
-- never waits. A stock item keeps what it was given ("stock", or "buy" when picked for a back-to-back sale).
CREATE OR REPLACE FUNCTION invoice_item_supply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE it record;
BEGIN
  IF NEW.line_kind <> 'product' THEN
    NEW.supply := 'stock';
  ELSIF NEW.item_id IS NOT NULL THEN
    SELECT kind, track_stock INTO it FROM items WHERE id = NEW.item_id;
    IF it.kind = 'service' THEN NEW.supply := 'stock';
    ELSIF NOT it.track_stock THEN NEW.supply := 'buy';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM accounting_settings s WHERE s.organization_id = NEW.organization_id AND s.negative_stock = 'allow') THEN
    NEW.supply := 'buy';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoice_item_supply BEFORE INSERT OR UPDATE OF item_id, line_kind, supply ON invoice_items FOR EACH ROW EXECUTE FUNCTION invoice_item_supply();
