-- One record for every customer and supplier: companies become contacts, the people who work there contact_people, the
-- separate suppliers table goes, and two small tables say what a contact is to us. Documents keep pointing at the same
-- rows; suppliers get a contact (the one they already had as a customer when the name is the same) and every bill,
-- payment and ledger line about them follows.
ALTER TABLE "contacts" RENAME TO "contact_people";--> statement-breakpoint
ALTER SEQUENCE "contacts_id_seq" RENAME TO "contact_people_id_seq";--> statement-breakpoint
ALTER INDEX "contacts_pkey" RENAME TO "contact_people_pkey";--> statement-breakpoint
ALTER INDEX "contacts_company_idx" RENAME TO "contact_people_company_idx";--> statement-breakpoint
ALTER INDEX "contacts_email_idx" RENAME TO "contact_people_email_idx";--> statement-breakpoint
ALTER INDEX IF EXISTS "contacts_org_id_uq" RENAME TO "contact_people_org_id_uq";--> statement-breakpoint
ALTER TABLE "contact_people" RENAME CONSTRAINT "contacts_organization_id_organizations_id_fk" TO "contact_people_organization_id_organizations_id_fk";--> statement-breakpoint
ALTER TABLE "contact_people" RENAME CONSTRAINT "contacts_company_id_companies_id_fk" TO "contact_people_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "companies" RENAME TO "contacts";--> statement-breakpoint
ALTER SEQUENCE "companies_id_seq" RENAME TO "contacts_id_seq";--> statement-breakpoint
ALTER INDEX "companies_pkey" RENAME TO "contacts_pkey";--> statement-breakpoint
ALTER INDEX IF EXISTS "companies_org_id_uq" RENAME TO "contacts_org_id_uq";--> statement-breakpoint
ALTER TABLE "contacts" RENAME CONSTRAINT "companies_organization_id_organizations_id_fk" TO "contacts_organization_id_organizations_id_fk";--> statement-breakpoint
ALTER TABLE "contacts" RENAME CONSTRAINT "companies_owner_id_users_id_fk" TO "contacts_owner_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "company_owners" RENAME CONSTRAINT "company_owners_company_id_companies_id_fk" TO "company_owners_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "activities" RENAME CONSTRAINT "activities_company_id_companies_id_fk" TO "activities_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "deals" RENAME CONSTRAINT "deals_company_id_companies_id_fk" TO "deals_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "invoices" RENAME CONSTRAINT "invoices_company_id_companies_id_fk" TO "invoices_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "payments" RENAME CONSTRAINT "payments_company_id_companies_id_fk" TO "payments_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "quotes" RENAME CONSTRAINT "quotes_company_id_companies_id_fk" TO "quotes_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "sales_orders" RENAME CONSTRAINT "sales_orders_company_id_companies_id_fk" TO "sales_orders_company_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "activities" RENAME COLUMN "contact_id" TO "person_id";--> statement-breakpoint
ALTER TABLE "deals" RENAME COLUMN "contact_id" TO "person_id";--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "contact_id" TO "person_id";--> statement-breakpoint
ALTER TABLE "sales_orders" RENAME COLUMN "contact_id" TO "person_id";--> statement-breakpoint
-- the link to a person is remade instead of renamed: "on delete set null" names its column
ALTER TABLE "activities" DROP CONSTRAINT "activities_contact_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT "deals_contact_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "quotes" DROP CONSTRAINT "quotes_contact_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "sales_orders" DROP CONSTRAINT "sales_orders_contact_id_contacts_id_fk";--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_person_id_contact_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."contact_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_person_id_contact_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."contact_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_person_id_contact_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."contact_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_person_id_contact_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."contact_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" RENAME COLUMN "emirate" TO "region";--> statement-breakpoint
ALTER TABLE "contacts" RENAME COLUMN "trn" TO "tax_number";--> statement-breakpoint
ALTER TABLE "contacts" RENAME COLUMN "trade_license_no" TO "registration_no";--> statement-breakpoint
ALTER TABLE "contacts" RENAME COLUMN "address" TO "street";--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "name_ar" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "country" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "area" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "city" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "postcode" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "email" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- "Outside UAE" was picked as a region: the customer is abroad, where was never asked
UPDATE "contacts" c SET region = CASE WHEN c.region LIKE 'Outside %' THEN '' ELSE c.region END, country = CASE WHEN c.region LIKE 'Outside %' THEN '' ELSE o.country END FROM "organizations" o WHERE o.id = c.organization_id;--> statement-breakpoint
-- tax numbers are kept without spaces and dashes, so the same number is found again
UPDATE "contacts" SET tax_number = upper(regexp_replace(tax_number, '[\s-]', '', 'g')) WHERE tax_number <> '';--> statement-breakpoint
DROP INDEX "companies_name_norm_idx";--> statement-breakpoint
CREATE INDEX "contacts_name_norm_idx" ON "contacts" USING btree ("organization_id","name_norm");--> statement-breakpoint
CREATE INDEX "contacts_tax_number_idx" ON "contacts" USING btree ("organization_id","tax_number");--> statement-breakpoint
CREATE TABLE "contact_customers" (
	"contact_id" integer PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"terms_days" integer,
	"credit_limit" numeric(14, 3),
	"since" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact_customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contact_suppliers" (
	"contact_id" integer PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"terms_days" integer,
	"bank_name" text DEFAULT '' NOT NULL,
	"iban" text DEFAULT '' NOT NULL,
	"since" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact_suppliers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_customers" ADD CONSTRAINT "contact_customers_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_customers" ADD CONSTRAINT "contact_customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_suppliers" ADD CONSTRAINT "contact_suppliers_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_suppliers" ADD CONSTRAINT "contact_suppliers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "org_isolation" ON "contact_customers" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "contact_suppliers" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
-- who is a customer today: added as one, or with an order, invoice, payment or won deal
INSERT INTO "contact_customers" (contact_id, organization_id, since)
SELECT c.id, c.organization_id, c.created_at FROM "contacts" c
WHERE c.is_customer
  OR EXISTS (SELECT 1 FROM sales_orders o WHERE o.company_id = c.id)
  OR EXISTS (SELECT 1 FROM invoices i WHERE i.company_id = c.id)
  OR EXISTS (SELECT 1 FROM payments p WHERE p.company_id = c.id)
  OR EXISTS (SELECT 1 FROM deals d WHERE d.company_id = c.id AND d.stage = 'won');--> statement-breakpoint
ALTER TABLE "contacts" DROP COLUMN "is_customer";--> statement-breakpoint
-- each supplier finds its contact: the first one of the same name, else a new one
DO $do$
DECLARE
  s record;
  norm text;
  tax text;
  cid integer;
BEGIN
  CREATE TEMP TABLE supplier_contact (supplier_id integer PRIMARY KEY, contact_id integer NOT NULL UNIQUE) ON COMMIT DROP;
  FOR s IN SELECT x.*, o.country AS home FROM suppliers x JOIN organizations o ON o.id = x.organization_id ORDER BY x.id LOOP
    -- the same rule as normName() in lib/contacts/match.ts
    norm := regexp_replace(regexp_replace(lower(s.name), 'l\.l\.c\.?|fz[- ]?(llc|co|e)|\yltd\y|\ylimited\y|\yfzco\y|\yfze\y|\yllc\y', '', 'g'), '[^a-z0-9؀-ۿ]+', '', 'g');
    tax := upper(regexp_replace(s.trn, '[\s-]', '', 'g'));
    SELECT c.id INTO cid FROM contacts c
      WHERE c.organization_id = s.organization_id AND norm <> '' AND c.name_norm = norm
        AND (c.tax_number = '' OR tax = '' OR c.tax_number = tax)
        AND NOT EXISTS (SELECT 1 FROM supplier_contact m WHERE m.contact_id = c.id)
      ORDER BY c.id LIMIT 1;
    IF cid IS NULL THEN
      INSERT INTO contacts (organization_id, name, name_norm, phone, email, street, city, country, tax_number, notes, created_at)
      VALUES (s.organization_id, s.name, norm, s.phone, s.email, s.address, s.location, s.home, tax, s.notes, s.created_at)
      RETURNING id INTO cid;
    ELSE
      UPDATE contacts c SET
        phone = coalesce(nullif(c.phone, ''), s.phone),
        email = coalesce(nullif(c.email, ''), s.email),
        street = coalesce(nullif(c.street, ''), s.address),
        city = coalesce(nullif(c.city, ''), s.location),
        tax_number = coalesce(nullif(c.tax_number, ''), tax),
        notes = trim(both E'\n' from c.notes || E'\n' || s.notes)
      WHERE c.id = cid;
    END IF;
    INSERT INTO supplier_contact VALUES (s.id, cid);
    INSERT INTO contact_suppliers (contact_id, organization_id, terms_days, bank_name, iban, since) VALUES (cid, s.organization_id, s.terms_days, s.bank_name, s.iban, s.created_at);
    IF s.contact_name <> '' THEN
      INSERT INTO contact_people (organization_id, company_id, name, phone) VALUES (s.organization_id, cid, s.contact_name, s.phone);
    END IF;
  END LOOP;
  ALTER TABLE bills DROP CONSTRAINT bills_supplier_id_suppliers_id_fk;
  ALTER TABLE supplier_payments DROP CONSTRAINT supplier_payments_supplier_id_suppliers_id_fk;
  UPDATE bills b SET supplier_id = m.contact_id FROM supplier_contact m WHERE m.supplier_id = b.supplier_id;
  UPDATE supplier_payments p SET supplier_id = m.contact_id FROM supplier_contact m WHERE m.supplier_id = p.supplier_id;
  -- posted entries never change; this only renames whom a line is about, so the lock is lifted for this one statement
  ALTER TABLE journal_lines DISABLE TRIGGER journal_lines_no_change;
  UPDATE journal_lines l SET party_id = m.contact_id FROM supplier_contact m WHERE l.party_type = 'supplier' AND m.supplier_id = l.party_id;
  ALTER TABLE journal_lines ENABLE TRIGGER journal_lines_no_change;
  UPDATE audit_log a SET entity_id = m.contact_id FROM supplier_contact m WHERE a.entity = 'supplier' AND m.supplier_id = a.entity_id;
END
$do$;
--> statement-breakpoint
DROP TABLE "suppliers";--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_contacts_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- whoever we sell to is a customer and whoever we buy from a supplier, however the document was made
CREATE FUNCTION contact_role() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF TG_ARGV[0] = 'customer' THEN
    INSERT INTO contact_customers (contact_id, organization_id) VALUES (NEW.company_id, NEW.organization_id) ON CONFLICT DO NOTHING;
  ELSIF NEW.supplier_id IS NOT NULL THEN
    INSERT INTO contact_suppliers (contact_id, organization_id) VALUES (NEW.supplier_id, NEW.organization_id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END
$fn$;
--> statement-breakpoint
CREATE TRIGGER contact_role AFTER INSERT OR UPDATE OF company_id ON sales_orders FOR EACH ROW EXECUTE FUNCTION contact_role('customer');--> statement-breakpoint
CREATE TRIGGER contact_role AFTER INSERT OR UPDATE OF company_id ON invoices FOR EACH ROW EXECUTE FUNCTION contact_role('customer');--> statement-breakpoint
CREATE TRIGGER contact_role AFTER INSERT OR UPDATE OF company_id ON payments FOR EACH ROW EXECUTE FUNCTION contact_role('customer');--> statement-breakpoint
CREATE TRIGGER contact_role AFTER INSERT OR UPDATE OF stage, company_id ON deals FOR EACH ROW WHEN (NEW.stage = 'won') EXECUTE FUNCTION contact_role('customer');--> statement-breakpoint
CREATE TRIGGER contact_role AFTER INSERT OR UPDATE OF supplier_id ON bills FOR EACH ROW EXECUTE FUNCTION contact_role('supplier');--> statement-breakpoint
CREATE TRIGGER contact_role AFTER INSERT OR UPDATE OF supplier_id ON supplier_payments FOR EACH ROW EXECUTE FUNCTION contact_role('supplier');
