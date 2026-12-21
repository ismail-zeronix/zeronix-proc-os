import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { methodLabel } from "@/lib/invoicing";
import { categoryLabel } from "@/lib/purchases";
import { exact } from "@/lib/money";
import { billCostSql, boughtFor, linkedCostSql, stockCostSql } from "@/lib/ledger/sale-cost";
import { monthLabel, monthsBetween, pct, REPORTS, type Report, type ReportKey } from "@/lib/reports";

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute<T>(q)).rows;
const n = (v: unknown) => exact(Number(v ?? 0));

/** Invoiced (before VAT) per month, sales only (not opening balances); cancelled ones too, their credit notes take them back out. */
async function salesByMonth(from: string, to: string) {
  const [inv, cn] = await Promise.all([
    rows<{ m: string; s: number; v: number }>(sql`SELECT to_char(issue_date, 'YYYY-MM') m, sum(subtotal)::float s, sum(vat_amount)::float v FROM invoices
      WHERE kind = 'sale' AND issue_date BETWEEN ${from} AND ${to} GROUP BY 1`),
    rows<{ m: string; s: number; v: number }>(sql`SELECT to_char(c.issue_date, 'YYYY-MM') m, sum(c.subtotal)::float s, sum(c.vat_amount)::float v FROM credit_notes c
      JOIN invoices i ON i.id = c.invoice_id WHERE i.kind = 'sale' AND c.issue_date BETWEEN ${from} AND ${to} GROUP BY 1`),
  ]);
  return { inv: new Map(inv.map((r) => [r.m, r])), cn: new Map(cn.map((r) => [r.m, r])) };
}

async function vatReport(from: string, to: string, period: string): Promise<Report> {
  const [inv, cn, bills, dn] = await Promise.all([
    rows<{ number: string; issue_date: string; customer_name: string; customer_trn: string; subtotal: number; vat_amount: number }>(sql`SELECT number, issue_date::text, customer_name, customer_trn, subtotal::float, vat_amount::float FROM invoices
      WHERE kind = 'sale' AND issue_date BETWEEN ${from} AND ${to} ORDER BY issue_date, number`),
    rows<{ number: string; issue_date: string; invoice: string; customer_name: string; subtotal: number; vat_amount: number }>(sql`SELECT c.number, c.issue_date::text, i.number invoice, i.customer_name, c.subtotal::float, c.vat_amount::float FROM credit_notes c
      JOIN invoices i ON i.id = c.invoice_id WHERE i.kind = 'sale' AND c.issue_date BETWEEN ${from} AND ${to} ORDER BY c.issue_date, c.number`),
    rows<{ number: string; bill_date: string; payee: string; trn: string; supplier_ref: string; category: string; subtotal: number; vat_amount: number }>(sql`SELECT b.number, b.bill_date::text, coalesce(s.name, b.paid_to) payee, coalesce(s.tax_number, '') trn, b.supplier_ref, b.category, b.subtotal::float, b.vat_amount::float
      FROM bills b LEFT JOIN contacts s ON s.id = b.supplier_id WHERE b.status <> 'void' AND b.kind <> 'opening' AND b.bill_date BETWEEN ${from} AND ${to} ORDER BY b.bill_date, b.number`),
    rows<{ subtotal: number; vat_amount: number }>(sql`SELECT subtotal::float, vat_amount::float FROM debit_notes WHERE vat_amount > 0 AND issue_date BETWEEN ${from} AND ${to}`),
  ]);
  const sum = (a: { subtotal: number; vat_amount: number }[], k: "subtotal" | "vat_amount") => exact(a.reduce((s, r) => s + n(r[k]), 0));
  const outNet = exact(sum(inv, "subtotal") - sum(cn, "subtotal"));
  const outVat = exact(sum(inv, "vat_amount") - sum(cn, "vat_amount"));
  const taxed = bills.filter((b) => n(b.vat_amount) > 0);
  const inNet = exact(sum(taxed, "subtotal") - sum(dn, "subtotal"));
  const inVat = exact(sum(taxed, "vat_amount") - sum(dn, "vat_amount"));
  const payable = exact(outVat - inVat);
  return {
    title: "VAT summary",
    period,
    kpis: [
      { label: "VAT on sales", value: outVat, kind: "money" },
      { label: "VAT on purchases", value: inVat, kind: "money", hint: "recoverable, with a tax invoice" },
      { label: payable >= 0 ? "VAT to pay" : "VAT to reclaim", value: Math.abs(payable), kind: "money" },
    ],
    tables: [
      {
        title: "Summary",
        columns: [{ label: "" }, { label: "Amount before VAT", kind: "money" }, { label: "VAT", kind: "money" }],
        rows: [
          ["Standard-rated sales (5%), after credit notes", outNet, outVat],
          ["Purchases and expenses with VAT", inNet, inVat],
        ],
        total: [payable >= 0 ? "Net VAT to pay" : "Net VAT to reclaim", null, Math.abs(payable)],
        note: "A quick look from the documents. The return itself, box by box, is the VAT return report. Opening balances are not included.",
      },
      {
        title: "Sales invoices",
        columns: [{ label: "Invoice" }, { label: "Date" }, { label: "Customer" }, { label: "Customer tax no." }, { label: "Before VAT", kind: "money" }, { label: "VAT", kind: "money" }],
        rows: inv.map((r) => [r.number, r.issue_date, r.customer_name, r.customer_trn, n(r.subtotal), n(r.vat_amount)]),
        total: ["Total", null, null, null, sum(inv, "subtotal"), sum(inv, "vat_amount")],
      },
      ...(cn.length
        ? [
            {
              title: "Credit notes",
              columns: [{ label: "Credit note" }, { label: "Date" }, { label: "Invoice" }, { label: "Customer" }, { label: "Before VAT", kind: "money" as const }, { label: "VAT", kind: "money" as const }],
              rows: cn.map((r) => [r.number, r.issue_date, r.invoice, r.customer_name, n(r.subtotal), n(r.vat_amount)]),
              total: ["Total", null, null, null, sum(cn, "subtotal"), sum(cn, "vat_amount")],
            },
          ]
        : []),
      {
        title: "Bills and expenses",
        columns: [{ label: "Bill" }, { label: "Date" }, { label: "Supplier" }, { label: "Supplier tax no." }, { label: "Their no." }, { label: "Category" }, { label: "Before VAT", kind: "money" }, { label: "VAT", kind: "money" }],
        rows: bills.map((r) => [r.number, r.bill_date, r.payee, r.trn, r.supplier_ref, categoryLabel(r.category), n(r.subtotal), n(r.vat_amount)]),
        total: ["Total", null, null, null, null, null, sum(bills, "subtotal"), sum(bills, "vat_amount")],
      },
    ],
  };
}

async function salesReport(from: string, to: string, period: string): Promise<Report> {
  // net of credit notes: a cancelled invoice and its credit note cancel out in the same period
  const [byCustomer, byOwner, s] = await Promise.all([
    rows<{ name: string; invoices: number; net: number }>(sql`SELECT i.customer_name name, count(*) FILTER (WHERE i.status <> 'cancelled')::int invoices,
        (sum(i.subtotal) - coalesce(sum((SELECT sum(c.subtotal) FROM credit_notes c WHERE c.invoice_id = i.id AND c.issue_date BETWEEN ${from} AND ${to})), 0))::float net
      FROM invoices i
      WHERE i.kind = 'sale' AND i.issue_date BETWEEN ${from} AND ${to} GROUP BY i.company_id, i.customer_name ORDER BY net DESC`),
    rows<{ name: string; invoices: number; net: number }>(sql`SELECT coalesce(u.name, 'No salesperson') name, count(*) FILTER (WHERE i.status <> 'cancelled')::int invoices,
        (sum(i.subtotal) - coalesce(sum((SELECT sum(c.subtotal) FROM credit_notes c WHERE c.invoice_id = i.id AND c.issue_date BETWEEN ${from} AND ${to})), 0))::float net
      FROM invoices i
      LEFT JOIN deals d ON d.id = i.deal_id LEFT JOIN sales_orders so ON so.id = i.order_id LEFT JOIN quotes sq ON sq.id = so.quote_id
      LEFT JOIN users u ON u.id = coalesce(d.owner_id, sq.owner_id)
      WHERE i.kind = 'sale' AND i.issue_date BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY net DESC`),
    salesByMonth(from, to),
  ]);
  const months = monthsBetween(from, to).map((m) => ({ m, net: exact(n(s.inv.get(m)?.s) - n(s.cn.get(m)?.s)) }));
  const total = exact(months.reduce((a, m) => a + m.net, 0));
  const live = byCustomer.filter((c) => n(c.net) !== 0);
  return {
    title: "Sales",
    period,
    kpis: [
      { label: "Net sales", value: total, kind: "money", hint: "before VAT" },
      { label: "Customers invoiced", value: live.length, kind: "int" },
      { label: "Invoices", value: byCustomer.reduce((a, c) => a + c.invoices, 0), kind: "int" },
      { label: "Biggest customer", value: n(live[0]?.net), kind: "money", hint: live[0]?.name },
    ],
    tables: [
      { title: "By customer", columns: [{ label: "Customer" }, { label: "Invoices", kind: "int" }, { label: "Net sales", kind: "money" }, { label: "Share", kind: "pct" }], rows: live.map((c) => [c.name, c.invoices, n(c.net), pct(n(c.net), total)]), total: ["Total", null, total, total ? 100 : null] },
      { title: "By salesperson", columns: [{ label: "Salesperson" }, { label: "Invoices", kind: "int" }, { label: "Net sales", kind: "money" }, { label: "Share", kind: "pct" }], rows: byOwner.map((c) => [c.name, c.invoices, n(c.net), pct(n(c.net), total)]), total: ["Total", null, total, total ? 100 : null] },
      ...(months.length > 1 ? [{ title: "By month", columns: [{ label: "Month" }, { label: "Net sales", kind: "money" as const }], rows: months.map((m) => [monthLabel(m.m), m.net]), total: ["Total", total] }] : []),
    ],
  };
}

async function profitReport(from: string, to: string, period: string): Promise<Report> {
  // every sale (not cancelled) invoiced in the period, by order or direct; real cost = its stock items and the bills for it, as in the books
  const list = await rows<{ number: string; customer: string; invoice: string; sale: number; quoted: number | null; covered: number | null; quoteSub: number | null; uncosted: number; billed: number; stock: number | null; bills: number }>(sql`
    SELECT coalesce(o.number, 'Direct') AS number, i.customer_name customer, i.number invoice, (i.subtotal - i.credited_net)::float sale, coalesce(o.cost_total, q.cost_total)::float quoted,
      coalesce(o.sold_with_cost, q.sold_with_cost)::float covered, coalesce(o.subtotal, q.subtotal)::float "quoteSub", coalesce(o.uncosted_lines, q.uncosted_lines, 0)::int uncosted,
      (coalesce((SELECT sum(${billCostSql}) FROM bills b WHERE ${boughtFor}), 0) + ${linkedCostSql})::float billed, ${stockCostSql(sql`i.id`)}::float stock,
      (SELECT count(*) FROM bills b WHERE ${boughtFor} OR (b.status <> 'void' AND EXISTS (SELECT 1 FROM bill_items bi JOIN invoice_items ii ON ii.id = bi.invoice_item_id WHERE bi.bill_id = b.id AND ii.invoice_id = i.id)))::int bills
    FROM invoices i LEFT JOIN sales_orders o ON o.id = i.order_id LEFT JOIN quotes q ON q.id = i.quote_id
    WHERE i.kind = 'sale' AND i.status <> 'cancelled' AND i.issue_date BETWEEN ${from} AND ${to}`);
  const data = list
    .map((r) => {
      const real = r.bills > 0 || r.stock != null;
      const cost = real ? exact(n(r.billed) + n(r.stock)) : r.quoted != null ? n(r.quoted) : null;
      // quote cost with uncosted lines: compare it with the part of the sale those costed lines make up, never the whole sale
      const partial = !real && r.quoted != null && r.uncosted > 0 && r.covered != null && n(r.quoteSub) > 0;
      const base = partial ? exact((n(r.sale) * n(r.covered)) / n(r.quoteSub)) : n(r.sale);
      const profit = cost != null ? exact(base - cost) : null;
      return { ...r, cost, profit, margin: profit != null ? pct(profit, base) : null, basis: real ? [r.stock != null && "Stock", r.bills > 0 && "Bills"].filter(Boolean).join(" and ") : r.quoted != null ? (partial ? "Quote (partial)" : "Quote") : "No cost" };
    })
    .sort((a, b) => (a.margin ?? 999) - (b.margin ?? 999));
  const sale = exact(data.reduce((s, r) => s + n(r.sale), 0));
  const withCost = data.filter((r) => r.profit != null);
  const profit = exact(withCost.reduce((s, r) => s + (r.profit ?? 0), 0));
  return {
    title: "Profit per sale",
    period,
    kpis: [
      { label: "Orders invoiced", value: data.length, kind: "int" },
      { label: "Sales", value: sale, kind: "money", hint: "before VAT" },
      { label: "Profit", value: profit, kind: "money", hint: withCost.length < data.length ? `${data.length - withCost.length} without a cost left out` : undefined },
      { label: "Average margin", value: pct(profit, exact(withCost.reduce((s, r) => s + n(r.sale), 0))) ?? 0, kind: "pct" },
    ],
    tables: [
      {
        title: "Sales, lowest margin first",
        columns: [{ label: "Order" }, { label: "Customer" }, { label: "Invoice" }, { label: "Sale", kind: "money" }, { label: "Cost", kind: "money" }, { label: "Cost from" }, { label: "Profit", kind: "money" }, { label: "Margin", kind: "pct" }],
        rows: data.map((r) => [r.number, r.customer, r.invoice, n(r.sale), r.cost, r.basis, r.profit, r.margin]),
        total: ["Total", null, null, sale, null, null, profit, null],
        note: "Cost is what the books show: items from stock at average cost, and the supplier bills for the sale. Without either, the cost saved on the quote. Quote (partial): some quote lines had no cost, so the profit covers only the costed lines.",
      },
    ],
  };
}

/** Cash is cash; a transfer, a card and a cheque the bank has taken are bank money. A cheque counts on the day it cleared. */
const CASH_OR_BANK = sql`CASE WHEN method = 'cash' THEN 'cash' ELSE 'bank' END`;

async function cashReport(from: string, to: string, period: string): Promise<Report> {
  const [inRows, outRows] = await Promise.all([
    rows<{ m: string; method: string; s: number }>(sql`SELECT to_char(paid_on, 'YYYY-MM') m, ${CASH_OR_BANK} AS method, sum(amount)::float s FROM (
      SELECT paid_on, method, amount FROM payments WHERE voided_at IS NULL AND method <> 'cheque'
      UNION ALL SELECT cleared_on, 'cheque', amount FROM cheques WHERE direction = 'in' AND status = 'cleared'
      UNION ALL SELECT refunded_on, method, amount FROM advance_refunds WHERE party = 'supplier' AND voided_at IS NULL
    ) x WHERE paid_on BETWEEN ${from} AND ${to} GROUP BY 1, 2`),
    rows<{ m: string; method: string; s: number }>(sql`SELECT to_char(paid_on, 'YYYY-MM') m, ${CASH_OR_BANK} AS method, sum(amount)::float s FROM (
      SELECT paid_on, method, amount FROM supplier_payments WHERE voided_at IS NULL AND method <> 'cheque'
      UNION ALL SELECT cleared_on, 'cheque', amount FROM cheques WHERE direction = 'out' AND status = 'cleared'
      UNION ALL SELECT refunded_on, method, amount FROM advance_refunds WHERE party = 'customer' AND voided_at IS NULL
    ) x WHERE paid_on BETWEEN ${from} AND ${to} GROUP BY 1, 2`),
  ]);
  const get = (list: typeof inRows, m: string, method?: string) => exact(list.filter((r) => r.m === m && (!method || r.method === method)).reduce((s, r) => s + n(r.s), 0));
  const months = monthsBetween(from, to);
  const table = months.map((m) => {
    const inn = get(inRows, m);
    const out = get(outRows, m);
    return [monthLabel(m), get(inRows, m, "cash"), get(inRows, m, "bank"), get(outRows, m, "cash"), get(outRows, m, "bank"), exact(inn - out)];
  });
  const tIn = exact(inRows.reduce((s, r) => s + n(r.s), 0));
  const tOut = exact(outRows.reduce((s, r) => s + n(r.s), 0));
  const col = (i: number) => exact(table.reduce((s, r) => s + Number(r[i]), 0));
  return {
    title: "Cash in and out",
    period,
    kpis: [
      { label: "Received", value: tIn, kind: "money" },
      { label: "Paid out", value: tOut, kind: "money" },
      { label: "Net", value: exact(tIn - tOut), kind: "money" },
    ],
    tables: [
      {
        title: "By month",
        columns: [{ label: "Month" }, { label: `In: ${methodLabel("cash")}`, kind: "money" }, { label: "In: Bank", kind: "money" }, { label: `Out: ${methodLabel("cash")}`, kind: "money" }, { label: "Out: Bank", kind: "money" }, { label: "Net", kind: "money" }],
        rows: table,
        total: ["Total", col(1), col(2), col(3), col(4), exact(tIn - tOut)],
        note: "Customer receipts and payment vouchers, voided ones left out. A cheque counts on the day the bank took it. Transfers and owner money are in Bank and cash.",
      },
    ],
  };
}

/** One report for a period (`receivables` and `payables` are as of today). */
export async function runReport(key: ReportKey, from: string, to: string, periodLabel: string): Promise<Report> {
  const period = `${periodLabel}: ${from} to ${to}`;
  switch (key) {
    case "vat":
      return vatReport(from, to, period);
    case "sales":
      return salesReport(from, to, period);
    case "profit":
      return profitReport(from, to, period);
    case "cash":
      return cashReport(from, to, period);
  }
}

export const reportTitle = (k: ReportKey) => REPORTS.find((r) => r.key === k)!.label;
