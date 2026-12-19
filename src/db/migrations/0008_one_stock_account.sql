-- One account for stock. Until now goods bought went to Inventory (1310) and stock items on to a second account (1330).
-- Now a stock item is Inventory until it is sold, and every other good bought is a cost on the day of its bill.
-- Posted entries never change; this only renames the account a line is on, so the lock is lifted for these statements.
DO $do$
BEGIN
  ALTER TABLE journal_lines DISABLE TRIGGER journal_lines_no_change;
  -- goods bought by bills (and taken out again by sales and notes): a cost, unless a person posted the line by hand
  UPDATE journal_lines l SET account_id = c.id
    FROM journal_entries e, accounts i, accounts c
    WHERE e.id = l.entry_id AND i.id = l.account_id AND i.system_key = 'inventory' AND c.organization_id = i.organization_id AND c.system_key = 'cogs'
      AND e.source_type NOT IN ('manual', 'opening', 'stock_count');
  -- stock items: the second account becomes the first
  UPDATE journal_lines l SET account_id = i.id
    FROM accounts s, accounts i
    WHERE s.id = l.account_id AND s.system_key = 'inventory_items' AND i.organization_id = s.organization_id AND i.system_key = 'inventory';
  ALTER TABLE journal_lines ENABLE TRIGGER journal_lines_no_change;

  UPDATE accounting_settings t SET account_map = t.account_map - 'inventory_items' WHERE t.account_map ? 'inventory_items';
  UPDATE accounting_settings t SET opening_map = (
      SELECT jsonb_object_agg(m.key, CASE WHEN s.id IS NULL THEN m.value ELSE to_jsonb(i.id) END)
      FROM jsonb_each(t.opening_map) m
      LEFT JOIN accounts s ON s.organization_id = t.organization_id AND s.system_key = 'inventory_items' AND m.value = to_jsonb(s.id)
      LEFT JOIN accounts i ON i.organization_id = t.organization_id AND i.system_key = 'inventory')
    WHERE t.opening_map <> '{}'::jsonb;
  DELETE FROM accounts WHERE system_key = 'inventory_items';
  UPDATE accounts SET description = 'Stock items on hand at average cost, or the value of the shelf at the last count' WHERE system_key = 'inventory';
  -- "goods back" now says one thing: units that left stock are in stock again
  UPDATE credit_notes c SET goods_back = false WHERE c.goods_back AND NOT EXISTS (SELECT 1 FROM stock_moves m WHERE m.source_type = 'credit_note' AND m.source_id = c.id);
  UPDATE stock_adjustments SET "offset" = 'cogs' WHERE "offset" = 'inventory';
END
$do$;
--> statement-breakpoint
ALTER TABLE "credit_notes" DROP COLUMN "goods_cost";
