CREATE TABLE "web_blocks" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer DEFAULT 1 NOT NULL,
	"ip" text DEFAULT '' NOT NULL,
	"visitor_key" text,
	"reason" text DEFAULT '' NOT NULL,
	"chat_id" integer,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "web_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "web_chats" ADD COLUMN "form_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "web_chats" ADD COLUMN "details_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "web_blocks" ADD CONSTRAINT "web_blocks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "web_blocks" ADD CONSTRAINT "web_blocks_chat_id_web_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."web_chats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "web_blocks" ADD CONSTRAINT "web_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "web_blocks_ip_idx" ON "web_blocks" USING btree ("ip");--> statement-breakpoint
CREATE INDEX "web_blocks_visitor_idx" ON "web_blocks" USING btree ("visitor_key");--> statement-breakpoint
CREATE POLICY "org_isolation" ON "web_blocks" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.org_id', true), '')::int) WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::int);