ALTER TABLE "site_customers" ADD COLUMN "country" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_quote_requests" ADD COLUMN "kind" text DEFAULT 'quote' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_quote_requests" ADD COLUMN "reference" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_quote_requests" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "site_quote_requests" ADD COLUMN "request_key" text;--> statement-breakpoint
ALTER TABLE "site_quote_requests" ADD COLUMN "customer_id" integer;--> statement-breakpoint
ALTER TABLE "site_quote_requests" ADD CONSTRAINT "site_quote_requests_request_key_unique" UNIQUE("request_key");