CREATE TABLE "site_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"content" jsonb,
	"draft" jsonb NOT NULL,
	"promote_home" boolean DEFAULT false NOT NULL,
	"media_folder_id" integer,
	"created_by" integer,
	"updated_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "site_campaigns_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "site_media_folders" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"parent_id" integer,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_media" ADD COLUMN "folder_id" integer;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "sale_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_media_folders" ADD CONSTRAINT "site_media_folders_parent_id_site_media_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."site_media_folders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_media" ADD CONSTRAINT "site_media_folder_id_site_media_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."site_media_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_media_folder_idx" ON "site_media" ("folder_id");--> statement-breakpoint
-- the folder every campaign files its banners under (Admin › Media library › Campaigns)
INSERT INTO "site_media_folders" ("name") VALUES ('Campaigns');
