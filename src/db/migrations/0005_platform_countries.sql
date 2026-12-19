CREATE TABLE "platform_countries" (
	"code" text PRIMARY KEY NOT NULL,
	"is_offered" boolean DEFAULT true NOT NULL,
	"checked_by" text DEFAULT '' NOT NULL,
	"checked_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_countries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "countries_read" ON "platform_countries" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
ALTER TABLE "platform_countries" FORCE ROW LEVEL SECURITY;
