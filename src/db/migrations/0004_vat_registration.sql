ALTER TABLE "organizations" ADD COLUMN "vat_from" date;--> statement-breakpoint
-- every company so far was treated as registered: from the first day its country had VAT
UPDATE "organizations" SET "vat_from" = CASE "country" WHEN 'OM' THEN DATE '2021-04-16' ELSE DATE '2018-01-01' END;
