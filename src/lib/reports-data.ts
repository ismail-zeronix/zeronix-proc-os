import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { billsByCategory } from "@/lib/bill-costs";
import { methodLabel } from "@/lib/invoicing";
import { categoryLabel } from "@/lib/purchases";
import { money, round2 } from "@/lib/quotation";
import { COST_STATES } from "@/lib/sale-cost-rules";
import { saleCosts } from "@/lib/sale-cost";
import { booksState, ledgerVat } from "@/lib/accounts-dashboard";
import { currentOrgId } from "@/lib/org";
import { buildPnl, monthLabel, monthsBetween, pct, REPORTS, type Report, type ReportKey } from "@/lib/reports";

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute<T>(q)).rows;
const n = (v: unknown) => round2(Number(v ?? 0));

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

/** Bills and expenses (before VAT) per month and category, voids and opening balances left out. */
async function costsByMonth(from: string, to: string) {
  return rows<{ m: string; category: string; s: number; v: number }>(sql`SELECT to_char(b.bill_date, 'YYYY-MM') m, c.category, sum(c.gross)::float s, sum(c.vat)::float v FROM bills b JOIN ${billsByCategory} c ON c.bill_id = b.id
    WHERE b.status <> 'void' AND b.kind <> 'opening' AND b.bill_date BETWEEN ${from} AND ${to} GROUP BY 1, 2`);
}

async function pnlReport(from: string, to: string, period: string): Promise<Report> {
  const [s, costs] = await Promise.all([salesByMonth(from, to), costsByMonth(from, to)]);
  const months = monthsBetween(from, to).map((m) => ({
    month: m,
    sales: n(s.inv.get(m)?.s),
    credits: n(s.cn.get(m)?.s),
    costs: Object.fromEntries(costs.filter((c) => c.m === m).map((c) => [c.category, n(c.s)])),
  }));
  const p = buildPnl({ months, categoryLabel });
  const t = p.totals;
  const lines: (string | number | null)[][] = [
    ["Sales (invoiced, before VAT)", t.sales, null],
    ["Less credit notes", t.credits ? -t.credits : 0, null],
    ["Net sales", t.net, 100],
    ["Cost of goods sold", t.cogs ? -t.cogs : 0, pct(t.cogs, t.net)],
    ["Gross profit", t.gross, pct(t.gross, t.net)],
    ...p.categories.map((c) => [c.label, -c.amount, pct(c.amount, t.net)] as (string | number | null)[]),
    ["Total expenses", t.exp ? -t.exp : 0, pct(t.exp, t.net)],
  ];
  return {
    title: "Profit and loss",
    period,
    kpis: [
      { label: "Net sales", value: t.net, kind: "money" },
      { label: "Gross profit", value: t.gross, kind: "money", hint: t.net ? `${pct(t.gross, t.net)}% of sales` : undefined },
      { label: "Expenses", value: t.exp, kind: "money" },
      { label: "Net profit", value: t.profit, kind: "money", hint: t.net ? `${pct(t.profit, t.net)}% of sales` : undefined },
    ],
    tables: [
      {
        title: "Profit and loss",
        columns: [{ label: "" }, { label: "AED", kind: "money" }, { label: "% of sales", kind: "pct" }],
        rows: lines,
        strong: [2, 4, 6 + p.categories.length],
        total: ["Net profit", t.profit, pct(t.profit, t.net)],
        note: "Sales by invoice date, costs by bill date, before VAT. Opening balances carried from Zoho are not included.",
      },
      ...(p.byMonth.length > 1
        ? [
            {
              title: "Month by month",
              columns: [{ label: "Month" }, { label: "Net sales", kind: "money" as const }, { label: "Cost of goods", kind: "money" as const }, { label: "Gross profit", kind: "money" as const }, { label: "Expenses", kind: "money" as const }, { label: "Net profit", kind: "money" as const }],
              rows: p.byMonth.map((m) => [monthLabel(m.month), m.net, m.cogs, m.gross, m.exp, m.profit]),
              total: ["Total", t.net, t.cogs, t.gross, t.exp, t.profit],
            },
          ]
        : []),
    ],
  };
}

async function vatReport(from: string, to: string, period: string): Promise<Report> {
  const [inv, cn, bills, dn] = await Promise.all([
    rows<{ number: string; issue_date: string; customer_name: string; customer_trn: string; subtotal: number; vat_amount: number }>(sql`SELECT number, issue_date::text, customer_name, customer_trn, subtotal::float, vat_amount::float FROM invoices
      WHERE kind = 'sale' AND issue_date BETWEEN ${from} AND ${to} ORDER BY issue_date, number`),
    rows<{ number: string; issue_date: string; invoice: string; customer_name: string; subtotal: number; vat_amount: number }>(sql`SELECT c.number, c.issue_date::text, i.number invoice, i.customer_name, c.subtotal::float, c.vat_amount::float FROM credit_notes c
      JOIN invoices i ON i.id = c.invoice_id WHERE i.kind = 'sale' AND c.issue_date BETWEEN ${from} AND ${to} ORDER BY c.issue_date, c.number`),
    rows<{ number: string; bill_date: string; payee: string; trn: string; supplier_ref: string; category: string; subtotal: number; vat_amount: number }>(sql`SELECT b.number, b.bill_date::text, coalesce(s.name, b.paid_to) payee, coalesce(s.trn, '') trn, b.supplier_ref, b.category, b.subtotal::float, b.vat_amount::float
      FROM bills b LEFT JOIN suppliers s ON s.id = b.supplier_id WHERE b.status <> 'void' AND b.kind <> 'opening' AND b.bill_date BETWEEN ${from} AND ${to} ORDER BY b.bill_date, b.number`),
    rows<{ subtotal: number; vat_amount: number }>(sql`SELECT subtotal::float, vat_amount::float FROM debit_notes WHERE vat_amount > 0 AND issue_date BETWEEN ${from} AND ${to}`),
  ]);
  const sum = (a: { subtotal: number; vat_amount: number }[], k: "subtotal" | "vat_amount") => round2(a.reduce((s, r) => s + n(r[k]), 0));
  const outNet = round2(sum(inv, "subtotal") - sum(cn, "subtotal"));
  const docOut = round2(sum(inv, "vat_amount") - sum(cn, "vat_amount"));
  const taxed = bills.filter((b) => n(b.vat_amount) > 0);
  const inNet = round2(sum(taxed, "subtotal") - sum(dn, "subtotal"));
  const docIn = round2(sum(taxed, "vat_amount") - sum(dn, "vat_amount"));
  // once the ledger runs, the VAT is what it says, as on the return; the documents below are the detail
  const orgId = await currentOrgId();
  const { cutover } = await booksState(orgId);
  const ledger = cutover && from >= cutover ? await ledgerVat(orgId, from, to) : null;
  const outVat = ledger?.output ?? docOut;
  const inVat = ledger?.input ?? docIn;
  const payable = round2(outVat - inVat);
  return {
    title: "VAT summary",
    period,
    notice:
      outVat !== docOut || inVat !== docIn
        ? `The books and the documents do not agree: the documents add up to ${money(docOut)} on sales and ${money(docIn)} on purchases. A document may be missing from the books, or a journal entry changed the VAT. An accountant can see why in Settings › Opening balances.`
        : undefined,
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
          ["Sales at every VAT rate, after credit notes", outNet, outVat],
          ["Purchases and expenses with VAT", inNet, inVat],
        ],
        total: [payable >= 0 ? "Net VAT to pay" : "Net VAT to reclaim", null, Math.abs(payable)],
        note: "VAT from the books once the ledger is on; amounts before VAT from the documents. The return itself, box by box, is the VAT return report. Opening balances are not included.",
      },
      {
        title: "Sales invoices",
        columns: [{ label: "Invoice" }, { label: "Date" }, { label: "Customer" }, { label: "Customer TRN" }, { label: "Before VAT", kind: "money" }, { label: "VAT", kind: "money" }],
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
        columns: [{ label: "Bill" }, { label: "Date" }, { label: "Supplier" }, { label: "Supplier TRN" }, { label: "Their no." }, { label: "Category" }, { label: "Before VAT", kind: "money" }, { label: "VAT", kind: "money" }],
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
  const months = monthsBetween(from, to).map((m) => ({ m, net: round2(n(s.inv.get(m)?.s) - n(s.cn.get(m)?.s)) }));
  const total = round2(months.reduce((a, m) => a + m.net, 0));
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
  const data = (await saleCosts(from, to)).sort((a, b) => (a.margin ?? 999) - (b.margin ?? 999));
  const sale = round2(data.reduce((s, r) => s + r.sale, 0));
  const withCost = data.filter((r) => r.profit != null);
  const projects = data.filter((r) => r.state === "project").length;
  const noCost = data.length - withCost.length - projects;
  const profit = round2(withCost.reduce((s, r) => s + (r.profit ?? 0), 0));
  const left = [noCost ? `${noCost} without a full cost` : "", projects ? `${projects} for projects` : ""].filter(Boolean).join(" and ");
  return {
    title: "Profit per sale",
    period,
    kpis: [
      { label: "Invoices", value: data.length, kind: "int" },
      { label: "Sales", value: sale, kind: "money", hint: "before VAT" },
      { label: "Profit", value: profit, kind: "money", hint: left ? `${left} left out` : undefined },
      { label: "Average margin", value: pct(profit, round2(withCost.reduce((s, r) => s + r.base, 0))) ?? 0, kind: "pct" },
    ],
    tables: [
      {
        title: "Sales, lowest margin first",
        columns: [{ label: "Order" }, { label: "Customer" }, { label: "Invoice" }, { label: "Sale", kind: "money" }, { label: "Cost", kind: "money" }, { label: "Cost is" }, { label: "Profit", kind: "money" }, { label: "Margin", kind: "pct" }],
        rows: data.map((r) => [r.orderNumber ?? "Direct", r.customer, r.number, r.sale, r.cost, `${COST_STATES[r.state].label}${r.partial ? " (some lines)" : ""}`, r.profit, r.margin]),
        links: Object.fromEntries(data.map((r, i) => [i, `/accounts/invoices/${r.id}`])),
        total: ["Total", null, null, sale, null, null, profit, null],
        note: "Final: the real cost from the books, with other bills linked to the sale. Estimated or Part billed: the cost saved on the quote, until every supplier bill is in. Some lines: part of the quote had no cost, so the profit covers only the rest. Project sales are in Profit per project.",
      },
    ],
  };
}

async function cashReport(from: string, to: string, period: string): Promise<Report> {
  const [inRows, outRows] = await Promise.all([
    rows<{ m: string; method: string; s: number }>(sql`SELECT to_char(paid_on, 'YYYY-MM') m, method, sum(amount)::float s FROM (
      SELECT paid_on, method, amount FROM payments WHERE voided_at IS NULL
      UNION ALL SELECT refunded_on, method, amount FROM advance_refunds WHERE party = 'supplier' AND voided_at IS NULL
    ) x WHERE paid_on BETWEEN ${from} AND ${to} GROUP BY 1, 2`),
    rows<{ m: string; method: string; s: number }>(sql`SELECT to_char(paid_on, 'YYYY-MM') m, method, sum(amount)::float s FROM (
      SELECT paid_on, method, amount FROM supplier_payments WHERE voided_at IS NULL
      UNION ALL SELECT refunded_on, method, amount FROM advance_refunds WHERE party = 'customer' AND voided_at IS NULL
    ) x WHERE paid_on BETWEEN ${from} AND ${to} GROUP BY 1, 2`),
  ]);
  const get = (list: typeof inRows, m: string, method?: string) => round2(list.filter((r) => r.m === m && (!method || r.method === method)).reduce((s, r) => s + n(r.s), 0));
  const months = monthsBetween(from, to);
  const table = months.map((m) => {
    const inn = get(inRows, m);
    const out = get(outRows, m);
    return [monthLabel(m), get(inRows, m, "cash"), get(inRows, m, "bank"), get(outRows, m, "cash"), get(outRows, m, "bank"), round2(inn - out)];
  });
  const tIn = round2(inRows.reduce((s, r) => s + n(r.s), 0));
  const tOut = round2(outRows.reduce((s, r) => s + n(r.s), 0));
  const col = (i: number) => round2(table.reduce((s, r) => s + Number(r[i]), 0));
  return {
    title: "Cash in and out",
    period,
    kpis: [
      { label: "Received", value: tIn, kind: "money" },
      { label: "Paid out", value: tOut, kind: "money" },
      { label: "Net", value: round2(tIn - tOut), kind: "money" },
    ],
    tables: [
      {
        title: "By month",
        columns: [{ label: "Month" }, { label: `In: ${methodLabel("cash")}`, kind: "money" }, { label: `In: ${methodLabel("bank")}`, kind: "money" }, { label: `Out: ${methodLabel("cash")}`, kind: "money" }, { label: `Out: ${methodLabel("bank")}`, kind: "money" }, { label: "Net", kind: "money" }],
        rows: table,
        total: ["Total", col(1), col(2), col(3), col(4), round2(tIn - tOut)],
        note: "Customer receipts and payment vouchers, voided ones left out.",
      },
    ],
  };
}

/** One report for a period (`receivables` and `payables` are as of today). */
export async function runReport(key: ReportKey, from: string, to: string, periodLabel: string): Promise<Report> {
  // typed dates are already in the label
  const period = periodLabel.includes(" to ") ? periodLabel : `${periodLabel}: ${from} to ${to}`;
  switch (key) {
    case "pnl":
      return pnlReport(from, to, period);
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
