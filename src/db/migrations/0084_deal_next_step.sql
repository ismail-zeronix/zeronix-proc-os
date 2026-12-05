ALTER TABLE "deals" ADD COLUMN "next_step" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "activities_at_idx" ON "activities" USING btree ("at");--> statement-breakpoint
-- open deals that already have a follow-up time get a plain "what"; the rest show "No next step" until someone sets one
UPDATE "deals" SET "next_step" = 'Follow up' WHERE "follow_up_at" IS NOT NULL AND "stage" NOT IN ('won', 'lost');
