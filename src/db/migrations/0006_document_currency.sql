ALTER TABLE "advance_refunds" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "debit_notes" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN "currency" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- a new document is in its company's currency unless it says otherwise; the same for the documents made so far
CREATE FUNCTION doc_currency() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF coalesce(NEW.currency, '') = '' THEN
    SELECT base_currency INTO NEW.currency FROM organizations WHERE id = NEW.organization_id;
  END IF;
  RETURN NEW;
END
$fn$;
--> statement-breakpoint
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quotes', 'sales_orders', 'invoices', 'credit_notes', 'payments', 'bills', 'debit_notes', 'advance_refunds', 'supplier_payments'] LOOP
    EXECUTE format('UPDATE %I d SET currency = o.base_currency FROM organizations o WHERE o.id = d.organization_id', t);
    EXECUTE format('CREATE TRIGGER doc_currency BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION doc_currency()', t);
  END LOOP;
END
$do$;
