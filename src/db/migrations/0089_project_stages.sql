DROP INDEX "invoices_live_quote_idx";--> statement-breakpoint
ALTER TABLE "deal_items" ALTER COLUMN "qty" SET DATA TYPE numeric(12, 2);--> statement-breakpoint
ALTER TABLE "deal_items" ALTER COLUMN "qty" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "stage" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD COLUMN "deal_id" integer;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_live_quote_idx" ON "invoices" USING btree ("quote_id") WHERE status <> 'cancelled' AND quote_id IS NOT NULL AND order_id IS NULL AND NOT stage;