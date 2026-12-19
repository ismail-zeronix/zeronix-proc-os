CREATE TABLE "books_checks" (
	"organization_id" integer PRIMARY KEY DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"day" date NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"off" integer NOT NULL,
	"off_since" date,
	"checks" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "books_checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "books_checks" ADD CONSTRAINT "books_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "org_isolation" ON "books_checks" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);