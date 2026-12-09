ALTER TABLE "bill_items" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "est_cost" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "no_cost" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "one_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "est_cost" numeric(14, 2);