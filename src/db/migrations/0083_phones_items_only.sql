ALTER TABLE "accounting_settings" ADD COLUMN "invoice_items_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "phone_e164" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "country" text DEFAULT 'AE' NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "email" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "phone_e164" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "country" text DEFAULT 'AE' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "supplies" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- existing numbers: UAE ones in their standard form (+971...), checked again by lib/phone.ts when the record is next saved
UPDATE "companies" SET "phone_e164" = x.e164 FROM (
  SELECT id, CASE
    WHEN d ~ '^9715[0-9]{8}$' OR d ~ '^971[2-9][0-9]{7}$' THEN '+' || d
    WHEN d ~ '^05[0-9]{8}$' OR d ~ '^0[2-9][0-9]{7}$' THEN '+971' || substr(d, 2)
    WHEN d ~ '^5[0-9]{8}$' THEN '+971' || d
    ELSE '' END AS e164
  FROM (SELECT id, regexp_replace(regexp_replace("phone", '[^0-9]', '', 'g'), '^00', '') AS d FROM "companies") n
) x WHERE x.id = "companies".id AND x.e164 <> '';--> statement-breakpoint
-- two records with the same number keep it only on the oldest; the others are asked for theirs at their next edit
UPDATE "companies" SET "phone_e164" = '' WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY "organization_id", "phone_e164" ORDER BY id) AS r FROM "companies" WHERE "phone_e164" <> '') q WHERE r > 1
);--> statement-breakpoint
-- existing numbers: UAE ones in their standard form (+971...), checked again by lib/phone.ts when the record is next saved
UPDATE "suppliers" SET "phone_e164" = x.e164 FROM (
  SELECT id, CASE
    WHEN d ~ '^9715[0-9]{8}$' OR d ~ '^971[2-9][0-9]{7}$' THEN '+' || d
    WHEN d ~ '^05[0-9]{8}$' OR d ~ '^0[2-9][0-9]{7}$' THEN '+971' || substr(d, 2)
    WHEN d ~ '^5[0-9]{8}$' THEN '+971' || d
    ELSE '' END AS e164
  FROM (SELECT id, regexp_replace(regexp_replace("phone", '[^0-9]', '', 'g'), '^00', '') AS d FROM "suppliers") n
) x WHERE x.id = "suppliers".id AND x.e164 <> '';--> statement-breakpoint
-- two records with the same number keep it only on the oldest; the others are asked for theirs at their next edit
UPDATE "suppliers" SET "phone_e164" = '' WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY "organization_id", "phone_e164" ORDER BY id) AS r FROM "suppliers" WHERE "phone_e164" <> '') q WHERE r > 1
);--> statement-breakpoint
-- customers marked as outside the UAE have their country picked at the next edit
UPDATE "companies" SET "country" = '' WHERE "emirate" = 'Outside UAE';--> statement-breakpoint
CREATE UNIQUE INDEX "companies_phone_uq" ON "companies" USING btree ("organization_id","phone_e164") WHERE "companies"."phone_e164" <> '';--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_phone_uq" ON "suppliers" USING btree ("organization_id","phone_e164") WHERE "suppliers"."phone_e164" <> '';