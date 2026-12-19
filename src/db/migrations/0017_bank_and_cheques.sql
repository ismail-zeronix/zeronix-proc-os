CREATE TABLE "bank_moves" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"currency" text DEFAULT '' NOT NULL,
	"number" text NOT NULL,
	"kind" text NOT NULL,
	"moved_on" date NOT NULL,
	"amount" numeric(15, 3) NOT NULL,
	"from_account_id" integer,
	"to_account_id" integer,
	"owner_account" text,
	"reference" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text DEFAULT '' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_moves_sides" CHECK (amount > 0 AND (kind IN ('transfer', 'owner_out')) = (from_account_id IS NOT NULL) AND (kind <> 'owner_out') = (to_account_id IS NOT NULL) AND (kind IN ('owner_in', 'owner_out')) = (owner_account IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "bank_moves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cheques" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"currency" text DEFAULT '' NOT NULL,
	"direction" text NOT NULL,
	"payment_id" integer,
	"supplier_payment_id" integer,
	"number" text NOT NULL,
	"bank" text DEFAULT '' NOT NULL,
	"due_on" date NOT NULL,
	"amount" numeric(15, 3) NOT NULL,
	"bank_account_id" integer,
	"status" text DEFAULT 'held' NOT NULL,
	"cleared_on" date,
	"returned_on" date,
	"return_reason" text DEFAULT '' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cheques_one_payment" CHECK ((direction = 'in' AND payment_id IS NOT NULL AND supplier_payment_id IS NULL) OR (direction = 'out' AND supplier_payment_id IS NOT NULL AND payment_id IS NULL))
);
--> statement-breakpoint
ALTER TABLE "cheques" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_moves" ADD CONSTRAINT "bank_moves_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_moves" ADD CONSTRAINT "bank_moves_from_account_id_bank_accounts_id_fk" FOREIGN KEY ("from_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_moves" ADD CONSTRAINT "bank_moves_to_account_id_bank_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_moves" ADD CONSTRAINT "bank_moves_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_supplier_payment_id_supplier_payments_id_fk" FOREIGN KEY ("supplier_payment_id") REFERENCES "public"."supplier_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_moves_org_number_uq" ON "bank_moves" USING btree ("organization_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "cheques_payment_uq" ON "cheques" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cheques_supplier_payment_uq" ON "cheques" USING btree ("supplier_payment_id");--> statement-breakpoint
CREATE INDEX "cheques_status_idx" ON "cheques" USING btree ("organization_id","status","due_on");--> statement-breakpoint
CREATE POLICY "org_isolation" ON "bank_moves" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE POLICY "org_isolation" ON "cheques" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);--> statement-breakpoint
CREATE TRIGGER doc_currency BEFORE INSERT ON "bank_moves" FOR EACH ROW EXECUTE FUNCTION doc_currency();--> statement-breakpoint
CREATE TRIGGER doc_currency BEFORE INSERT ON "cheques" FOR EACH ROW EXECUTE FUNCTION doc_currency();
