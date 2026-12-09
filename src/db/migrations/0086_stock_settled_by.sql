ALTER TABLE "stock_moves" ADD COLUMN "settled_by_move_id" integer;--> statement-breakpoint
ALTER TABLE "stock_moves" ADD COLUMN "settled_qty" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_settled_by_move_id_stock_moves_id_fk" FOREIGN KEY ("settled_by_move_id") REFERENCES "public"."stock_moves"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_moves_return_idx" ON "stock_moves" USING btree ("return_of_move_id") WHERE "stock_moves"."return_of_move_id" IS NOT NULL;--> statement-breakpoint
UPDATE "stock_moves" s SET
  "settled_by_move_id" = (SELECT max(m.id) FROM "stock_moves" m WHERE m.organization_id = s.organization_id AND m.item_id = s.item_id AND m.id < s.id AND m.qty > 0 AND m.kind IN ('opening', 'purchase', 'sale_return', 'adjust_in')),
  "settled_qty" = CASE WHEN s.unit_cost > 0 THEN round(-s.value / s.unit_cost, 2) END
WHERE s.kind = 'settle';
