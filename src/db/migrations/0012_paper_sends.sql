-- Which paper an email carried, so the paper can say when it was last sent and to whom.
ALTER TABLE "mail_sent_log" ADD COLUMN "doc_type" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "mail_sent_log" ADD COLUMN "doc_id" integer;--> statement-breakpoint
CREATE INDEX "mail_sent_doc_idx" ON "mail_sent_log" USING btree ("organization_id","doc_type","doc_id");