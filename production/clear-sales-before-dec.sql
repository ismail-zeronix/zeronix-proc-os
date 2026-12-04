-- One-off, owner-approved 2026-12-04: start the sales books on 1 December 2026.
-- Removes every invoice dated before 2026-12-01 with its receipts, credit notes and all sales orders (with their
-- delivery notes), renames the one December invoice INV-00013 to INV-ZRNX-0117490, and sets the new invoice and
-- receipt series. Nothing else changes: bills keep their rows (only the link to a deleted order is cleared).
--
-- Run: psql -v ON_ERROR_STOP=1 -v commit=0 -f clear-sales-before-dec.sql   (commit=0: prints counts, rolls back)
--      psql -v ON_ERROR_STOP=1 -v commit=1 -f clear-sales-before-dec.sql   (commit=1: keeps the changes)
-- Every guard below matches the 2026-12-04 survey; if production has moved on, the script stops and changes nothing.

\set QUIET on
BEGIN;

CREATE TEMP TABLE before_counts AS
SELECT t, n FROM (VALUES
  ('companies', (SELECT count(*) FROM companies)), ('contacts', (SELECT count(*) FROM contacts)),
  ('deals', (SELECT count(*) FROM deals)), ('quotes', (SELECT count(*) FROM quotes)),
  ('quote_items', (SELECT count(*) FROM quote_items)), ('bills', (SELECT count(*) FROM bills)),
  ('bill_items', (SELECT count(*) FROM bill_items)), ('supplier_payments', (SELECT count(*) FROM supplier_payments)),
  ('users', (SELECT count(*) FROM users)), ('files', (SELECT count(*) FROM files)),
  ('activities', (SELECT count(*) FROM activities)), ('items', (SELECT count(*) FROM items))
) v(t, n);

DO $$
DECLARE
  n_gone int; n_keep int; n_pay int; n_alloc_other int; n_cn int; n_ord int; n_je int; n_sm int; n_refund int; n_billinv int;
BEGIN
  SELECT count(*) INTO n_gone FROM invoices WHERE issue_date < '2026-12-01';
  SELECT count(*) INTO n_keep FROM invoices WHERE issue_date >= '2026-12-01';
  SELECT count(*) INTO n_pay FROM payments;
  -- a receipt that also pays a December invoice must not go
  SELECT count(*) INTO n_alloc_other FROM payment_allocations a JOIN invoices i ON i.id = a.invoice_id WHERE i.issue_date >= '2026-12-01';
  SELECT count(*) INTO n_cn FROM credit_notes;
  SELECT count(*) INTO n_ord FROM sales_orders;
  SELECT count(*) INTO n_je FROM journal_entries;
  SELECT count(*) INTO n_sm FROM stock_moves;
  SELECT count(*) INTO n_refund FROM advance_refunds;
  SELECT count(*) INTO n_billinv FROM bills WHERE invoice_id IS NOT NULL;
  IF n_gone <> 65 OR n_keep <> 1 OR n_pay <> 37 OR n_alloc_other <> 0 OR n_cn <> 3 OR n_ord <> 7 OR n_je <> 0 OR n_sm <> 0 OR n_refund <> 0 OR n_billinv <> 0 THEN
    RAISE EXCEPTION 'Production has changed since the survey (gone %, keep %, receipts %, dec allocations %, credit notes %, orders %, journals %, stock moves %, refunds %, bills on invoices %). Nothing was changed.',
      n_gone, n_keep, n_pay, n_alloc_other, n_cn, n_ord, n_je, n_sm, n_refund, n_billinv;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM invoices WHERE number = 'INV-00013' AND issue_date >= '2026-12-01') THEN
    RAISE EXCEPTION 'INV-00013 is not the December invoice any more. Nothing was changed.';
  END IF;
  IF EXISTS (SELECT 1 FROM invoices WHERE number = 'INV-ZRNX-0117490') THEN
    RAISE EXCEPTION 'INV-ZRNX-0117490 already exists. Nothing was changed.';
  END IF;
END $$;

CREATE TEMP TABLE gone AS SELECT id FROM invoices WHERE issue_date < '2026-12-01';
CREATE TEMP TABLE gone_payments AS
  SELECT DISTINCT payment_id AS id FROM payment_allocations WHERE invoice_id IN (SELECT id FROM gone)
  UNION SELECT id FROM payments WHERE invoice_id IN (SELECT id FROM gone);

DELETE FROM credit_notes WHERE invoice_id IN (SELECT id FROM gone);           -- credit_note_items cascade
DELETE FROM payment_allocations WHERE invoice_id IN (SELECT id FROM gone);
DELETE FROM payments WHERE id IN (SELECT id FROM gone_payments);
DELETE FROM invoices WHERE id IN (SELECT id FROM gone);                       -- invoice_items cascade
UPDATE bills SET order_id = NULL WHERE order_id IS NOT NULL;                  -- ZBL-2026-0004 keeps its row
DELETE FROM sales_orders;                                                     -- sales_order_items cascade
UPDATE invoices SET number = 'INV-ZRNX-0117490' WHERE number = 'INV-00013';

INSERT INTO settings (key, value) VALUES
  ('invoice_prefix', 'INV-ZRNX-'), ('invoice_next_number', '117491'), ('invoice_digits', '7'),
  ('receipt_prefix', 'ZRNX-RCPT-'), ('receipt_next_number', '117244'), ('receipt_digits', '6')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

INSERT INTO audit_log (organization_id, action, entity, summary, after)
VALUES (1, 'accounts.clear', 'settings', 'Sales books start 2026-12-01: invoices before December, their receipts and credit notes, and all sales orders removed; INV-00013 renamed INV-ZRNX-0117490',
  jsonb_build_object('invoices', 65, 'receipts', 37, 'credit_notes', 3, 'sales_orders', 7, 'invoice_next', 'INV-ZRNX-0117491', 'receipt_next', 'ZRNX-RCPT-117244'));

\set QUIET off
\echo '--- after ---'
SELECT 'invoices' t, count(*) FROM invoices UNION ALL SELECT 'invoice_items', count(*) FROM invoice_items
UNION ALL SELECT 'payments', count(*) FROM payments UNION ALL SELECT 'payment_allocations', count(*) FROM payment_allocations
UNION ALL SELECT 'credit_notes', count(*) FROM credit_notes UNION ALL SELECT 'credit_note_items', count(*) FROM credit_note_items
UNION ALL SELECT 'sales_orders', count(*) FROM sales_orders UNION ALL SELECT 'sales_order_items', count(*) FROM sales_order_items
UNION ALL SELECT 'bills with order', count(*) FROM bills WHERE order_id IS NOT NULL;
SELECT number, issue_date, customer_name, total, status FROM invoices;
SELECT key, value FROM settings WHERE key LIKE 'invoice%' OR key LIKE 'receipt%' ORDER BY key;
\echo '--- must be unchanged (0 rows = all the same) ---'
SELECT b.t, b.n AS before, a.n AS after FROM before_counts b JOIN (VALUES
  ('companies', (SELECT count(*) FROM companies)), ('contacts', (SELECT count(*) FROM contacts)),
  ('deals', (SELECT count(*) FROM deals)), ('quotes', (SELECT count(*) FROM quotes)),
  ('quote_items', (SELECT count(*) FROM quote_items)), ('bills', (SELECT count(*) FROM bills)),
  ('bill_items', (SELECT count(*) FROM bill_items)), ('supplier_payments', (SELECT count(*) FROM supplier_payments)),
  ('users', (SELECT count(*) FROM users)), ('files', (SELECT count(*) FROM files)),
  ('activities', (SELECT count(*) FROM activities)), ('items', (SELECT count(*) FROM items))
) a(t, n) ON a.t = b.t WHERE a.n <> b.n;

\if :commit
COMMIT;
\echo 'COMMITTED'
\else
ROLLBACK;
\echo 'DRY RUN: rolled back, nothing changed'
\endif
