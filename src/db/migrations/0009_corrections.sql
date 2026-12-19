-- Correcting saved documents: what they said before each change, and which stock moves a void or a correction took back.
CREATE TABLE "document_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT nullif(current_setting('app.org_id', true), '')::int NOT NULL,
	"doc_type" text NOT NULL,
	"doc_id" integer NOT NULL,
	"version" integer NOT NULL,
	"reason" text NOT NULL,
	"changes" text[] DEFAULT '{}'::text[] NOT NULL,
	"before" jsonb NOT NULL,
	"changed_by" integer,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "stock_moves_line_uq";--> statement-breakpoint
ALTER TABLE "stock_moves" ADD COLUMN "voided" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "stock_moves" m SET "voided" = true WHERE EXISTS (SELECT 1 FROM "stock_moves" v WHERE v."kind" = 'void' AND v."return_of_move_id" = m."id");--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_versions_doc_uq" ON "document_versions" USING btree ("organization_id","doc_type","doc_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_moves_line_uq" ON "stock_moves" USING btree ("organization_id","source_type","source_id","source_line_id","kind") WHERE "stock_moves"."source_line_id" IS NOT NULL AND "stock_moves"."kind" NOT IN ('settle', 'void') AND NOT "stock_moves"."voided";--> statement-breakpoint
CREATE POLICY "org_isolation" ON "document_versions" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);