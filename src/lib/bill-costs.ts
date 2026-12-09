import { sql } from "drizzle-orm";

const otherLines = sql`
  SELECT bi.bill_id, bi.category, sum(round(bi.qty * bi.unit_cost, 2)) AS gross,
    sum(round(bi.qty * bi.unit_cost, 2) - coalesce((SELECT sum(round(d.qty * d.unit_cost, 2)) FROM debit_note_items d WHERE d.bill_item_id = bi.id), 0)) AS net,
    sum(CASE WHEN bi.tax_code = 'SR' THEN round(bi.qty * bi.unit_cost * 0.05, 2) ELSE 0 END) AS vat
  FROM bill_items bi WHERE bi.category IS NOT NULL GROUP BY 1, 2`;

/**
 * Bills and expenses split by category, for a FROM or JOIN: bill_id, category, gross (before VAT), net (less debit notes)
 * and vat. One row per bill, plus one for each "Other cost" category on its lines; the rows of a bill add up to the bill.
 */
export const billsByCategory = sql`(
  SELECT x.bill_id, x.category, x.gross, x.net, x.vat FROM (${otherLines}) x
  UNION ALL
  SELECT m.id, m.category, m.subtotal - coalesce(o.gross, 0), m.subtotal - m.credited_net - coalesce(o.net, 0), m.vat_amount - coalesce(o.vat, 0)
  FROM bills m LEFT JOIN (SELECT y.bill_id, sum(y.gross) AS gross, sum(y.net) AS net, sum(y.vat) AS vat FROM (${otherLines}) y GROUP BY 1) o ON o.bill_id = m.id
  WHERE o.gross IS NULL OR m.subtotal <> o.gross
)`;
