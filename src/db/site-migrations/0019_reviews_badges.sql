CREATE TABLE "site_badges" (
	"id" serial PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"color" text DEFAULT 'red' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_review_photos" (
	"id" serial PRIMARY KEY NOT NULL,
	"review_id" integer,
	"request_id" integer,
	"stored_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"width" integer DEFAULT 0 NOT NULL,
	"height" integer DEFAULT 0 NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_review_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"sent_by" integer,
	"last_error" text DEFAULT '' NOT NULL,
	"service_rating" integer,
	"service_comment" text DEFAULT '' NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_review_requests_order_id_unique" UNIQUE("order_id"),
	CONSTRAINT "site_review_requests_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "site_reviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"order_id" integer,
	"request_id" integer,
	"author_name" text NOT NULL,
	"email" text NOT NULL,
	"rating" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reject_reason" text DEFAULT '' NOT NULL,
	"moderated_by" integer,
	"moderated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_products" ADD COLUMN "badges" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "site_review_photos" ADD CONSTRAINT "site_review_photos_review_id_site_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."site_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_review_photos" ADD CONSTRAINT "site_review_photos_request_id_site_review_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."site_review_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_review_requests" ADD CONSTRAINT "site_review_requests_order_id_site_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."site_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_reviews" ADD CONSTRAINT "site_reviews_product_id_site_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."site_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_reviews" ADD CONSTRAINT "site_reviews_order_id_site_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."site_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_reviews" ADD CONSTRAINT "site_reviews_request_id_site_review_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."site_review_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_review_photos_review_idx" ON "site_review_photos" USING btree ("review_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_reviews_order_product_uq" ON "site_reviews" USING btree ("order_id","product_id");--> statement-breakpoint
CREATE INDEX "site_reviews_product_idx" ON "site_reviews" USING btree ("product_id","status");--> statement-breakpoint
CREATE INDEX "site_reviews_status_idx" ON "site_reviews" USING btree ("status","created_at");--> statement-breakpoint
INSERT INTO "site_badges" ("label", "color", "sort") VALUES ('Hot', 'orange', 1), ('Deal', 'gold', 2), ('New', 'green', 3), ('Best seller', 'purple', 4);
