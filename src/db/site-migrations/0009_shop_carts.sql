CREATE TABLE "site_carts" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"customer_id" integer,
	"email" text DEFAULT '' NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"item_count" integer DEFAULT 0 NOT NULL,
	"total" numeric(12, 2) DEFAULT '0' NOT NULL,
	"stage" text DEFAULT 'cart' NOT NULL,
	"session_key" text DEFAULT '' NOT NULL,
	"chat_visitor" text DEFAULT '' NOT NULL,
	"device" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"landing" text DEFAULT '' NOT NULL,
	"referrer" text DEFAULT '' NOT NULL,
	"utm" jsonb,
	"last_page" text DEFAULT '' NOT NULL,
	"order_number" text DEFAULT '' NOT NULL,
	"ordered_at" timestamp with time zone,
	"offer" text DEFAULT '' NOT NULL,
	"offer_used_at" timestamp with time zone,
	"reminders" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dismissed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_carts_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "site_carts" ADD CONSTRAINT "site_carts_customer_id_site_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."site_customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_carts_updated_idx" ON "site_carts" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "site_carts_customer_idx" ON "site_carts" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "site_carts_email_idx" ON "site_carts" USING btree ("email");