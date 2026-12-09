#!/usr/bin/env bash
# Fresh books (2026-12-05): clears Accounts so the owner re-enters December from scratch, with stock starting 1 Dec 2026.
#
#   Removed: every invoice (and its lines, receipts, allocations, credit notes, refunds), every supplier bill and payment
#   made (and debit notes), every expense BEFORE 1 Dec 2026, every ledger entry, VAT returns, payslips and salary
#   advances, change requests and edit history, stale "Collect payment" tasks, and the Projects app's projects with their
#   CRM project deals (quotes, BOQ, proposals, checklist tasks, timeline, notifications).
#   Kept: expenses dated 1 Dec 2026 or later with their payment vouchers; customers, suppliers, contacts, product deals
#   and their quotes, items, chart of accounts, bank accounts, settings.
#   Then: the invoice series goes back to the first number removed, journal/payslip/advance series to 1, stock starts
#   1 Dec 2026 (no opening count).
#
# Dry run by default: everything runs in one transaction that is rolled back, printing the counts before and after.
#   bash production/fresh-books.sh            # dry run
#   APPLY=1 bash production/fresh-books.sh    # do it (take a backup first: production/backup-postgres.sh)
# DB_NAME=... runs it against another database in the same container (rehearsal on a restored copy).
set -euo pipefail
CONTAINER="${CONTAINER:-zeronix-postgres}"
END="ROLLBACK"
[ "${APPLY:-0}" = "1" ] && END="COMMIT"
DB_ARG='-d "$POSTGRES_DB"'
[ -n "${DB_NAME:-}" ] && DB_ARG="-d $DB_NAME"
echo "fresh-books: $([ "$END" = COMMIT ] && echo APPLY || echo 'DRY RUN (rolled back)') on ${DB_NAME:-the live database}"

sudo docker exec -i "$CONTAINER" sh -c "psql -U \"\$POSTGRES_USER\" $DB_ARG -v ON_ERROR_STOP=1 -At -F ' | ' -q" <<SQL
BEGIN;
SET LOCAL app.ledger_maintenance = 'on';

CREATE TEMP TABLE keep_bills ON COMMIT DROP AS SELECT id FROM bills WHERE kind = 'expense' AND bill_date >= DATE '2026-12-01';
CREATE TEMP TABLE keep_pays ON COMMIT DROP AS SELECT DISTINCT a.payment_id AS id FROM supplier_payment_allocations a WHERE a.bill_id IN (SELECT id FROM keep_bills);
CREATE TEMP TABLE gone_deals ON COMMIT DROP AS SELECT id FROM deals WHERE kind = 'project';
CREATE TEMP TABLE gone_projects ON COMMIT DROP AS SELECT id FROM projects WHERE deal_id IN (SELECT id FROM gone_deals);
CREATE TEMP TABLE first_invoice ON COMMIT DROP AS
  SELECT min(substring(number FROM '([0-9]+)\$')::bigint) AS n FROM invoices WHERE number LIKE (SELECT value FROM settings WHERE key = 'invoice_prefix') || '%';

CREATE TEMP VIEW tally AS
  SELECT 'invoices' AS what, count(*) AS n FROM invoices
  UNION ALL SELECT 'receipts', count(*) FROM payments
  UNION ALL SELECT 'credit notes', count(*) FROM credit_notes
  UNION ALL SELECT 'refunds', count(*) FROM advance_refunds
  UNION ALL SELECT 'bills', count(*) FROM bills WHERE kind <> 'expense'
  UNION ALL SELECT 'expenses', count(*) FROM bills WHERE kind = 'expense'
  UNION ALL SELECT 'payments made', count(*) FROM supplier_payments
  UNION ALL SELECT 'debit notes', count(*) FROM debit_notes
  UNION ALL SELECT 'ledger entries', count(*) FROM journal_entries
  UNION ALL SELECT 'ledger lines', count(*) FROM journal_lines
  UNION ALL SELECT 'VAT returns', count(*) FROM vat_returns
  UNION ALL SELECT 'payslips', count(*) FROM payslips
  UNION ALL SELECT 'salary advances', count(*) FROM employee_advances
  UNION ALL SELECT 'change requests', count(*) FROM change_requests
  UNION ALL SELECT 'edit history', count(*) FROM document_revisions
  UNION ALL SELECT 'collect tasks', count(*) FROM tasks WHERE title LIKE 'Collect payment:%'
  UNION ALL SELECT 'projects', count(*) FROM projects
  UNION ALL SELECT 'deals (all)', count(*) FROM deals
  UNION ALL SELECT 'project deals', count(*) FROM deals WHERE kind = 'project'
  UNION ALL SELECT 'quotes (all)', count(*) FROM quotes
  UNION ALL SELECT 'customers', count(*) FROM companies
  UNION ALL SELECT 'suppliers', count(*) FROM suppliers
  UNION ALL SELECT 'items', count(*) FROM items
  UNION ALL SELECT 'accounts (chart)', count(*) FROM accounts;

\echo '== before'
SELECT * FROM tally;
\echo '== expenses kept'
SELECT b.number, b.bill_date, b.total, coalesce(s.name, b.paid_to) FROM bills b LEFT JOIN suppliers s ON s.id = b.supplier_id WHERE b.id IN (SELECT id FROM keep_bills) ORDER BY b.id;
\echo '== projects removed'
SELECT p.number, d.title, d.stage FROM projects p JOIN deals d ON d.id = p.deal_id WHERE d.id IN (SELECT id FROM gone_deals) ORDER BY p.number;
\echo '== invoices removed'
SELECT number, issue_date, total, customer_name FROM invoices ORDER BY id;

-- reminders and links that would point at nothing
DELETE FROM tasks WHERE title LIKE 'Collect payment:%';
DELETE FROM tasks WHERE (related_type = 'deal' AND related_id IN (SELECT id FROM gone_deals)) OR (related_type = 'project' AND related_id IN (SELECT id FROM gone_projects));
DELETE FROM notifications WHERE
  substring(link FROM '^/crm/deals/([0-9]+)')::int IN (SELECT id FROM gone_deals)
  OR substring(link FROM '^/projects/list/([0-9]+)')::int IN (SELECT id FROM gone_projects)
  OR link ~ '^/accounts/(invoices|bills|payments|payments-made|credit-notes|debit-notes|journals|payroll)/[0-9]';

-- money in
DELETE FROM advance_refunds;
DELETE FROM payment_allocations;
DELETE FROM credit_note_items;
DELETE FROM credit_notes;
DELETE FROM payments;

-- money out (December expenses and their vouchers stay)
DELETE FROM supplier_payment_allocations WHERE payment_id NOT IN (SELECT id FROM keep_pays);
DELETE FROM debit_note_items;
DELETE FROM debit_notes;
DELETE FROM supplier_payments WHERE id NOT IN (SELECT id FROM keep_pays);
DELETE FROM bills WHERE id NOT IN (SELECT id FROM keep_bills);
DELETE FROM invoices;

-- the ledger, from zero
DELETE FROM stock_moves;
DELETE FROM journal_lines;
DELETE FROM journal_entries WHERE reversal_of_id IS NOT NULL;
DELETE FROM journal_entries;
DELETE FROM vat_returns;
DELETE FROM change_requests;
DELETE FROM doc_drafts;
DELETE FROM document_revisions;

-- payroll
DELETE FROM payslips;
DELETE FROM employee_advances;

-- the Projects app's projects: their deals take quotes, BOQ, proposals, checklist, timeline and team with them
DELETE FROM deals WHERE id IN (SELECT id FROM gone_deals);

-- number series and stock start
UPDATE settings SET value = (SELECT n::text FROM first_invoice) WHERE key = 'invoice_next_number' AND (SELECT n FROM first_invoice) IS NOT NULL;
UPDATE doc_series SET next_number = 1 WHERE key IN ('journal', 'payslip', 'advance');
UPDATE accounting_settings SET stock_start = DATE '2026-12-01', updated_at = now() WHERE stock_start IS NULL;

\echo '== after'
SELECT * FROM tally;
\echo '== series and stock'
SELECT key, value FROM settings WHERE key IN ('invoice_prefix', 'invoice_next_number', 'receipt_prefix', 'receipt_next_number') ORDER BY key;
SELECT key, prefix, fiscal_year, next_number FROM doc_series ORDER BY key;
SELECT organization_id, cutover_date, stock_start, negative_stock FROM accounting_settings;
\echo '== every ledger balance (should be none)'
SELECT count(*) AS lines_left FROM journal_lines;

$END;
SQL
echo "fresh-books: done ($END)"
