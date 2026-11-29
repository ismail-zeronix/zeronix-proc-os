ALTER TABLE "site_customers" ADD COLUMN "addresses" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "site_orders" ADD COLUMN "location" jsonb;--> statement-breakpoint
UPDATE "site_customers" SET "addresses" = jsonb_build_array(jsonb_build_object('id', 'a1', 'label', 'Address', 'emirate', "address"->>'emirate', 'area', coalesce("address"->>'area', ''), 'street', coalesce("address"->>'street', ''), 'isDefault', true)) WHERE coalesce("address"->>'emirate', '') <> '' AND "addresses" = '[]'::jsonb;
