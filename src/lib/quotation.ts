/** Quote rules in one place (pure, no database): numbers, prices, totals, statuses and the WhatsApp text. */
import { fromMinor, money, pctOf, roundMoney, toMinor, type CurrencyFormat, type Dp } from "@/lib/money";

export const QUOTE_STATUSES = [
  { key: "draft", label: "Draft", hint: "Made, not yet sent to the customer" },
  { key: "sent", label: "Sent", hint: "Waiting for their answer" },
  { key: "accepted", label: "Accepted", hint: "The customer said yes" },
  { key: "rejected", label: "Rejected", hint: "The customer said no" },
  { key: "expired", label: "Expired", hint: "Passed its valid-until date" },
] as const;

export type QuoteStatus = (typeof QUOTE_STATUSES)[number]["key"];

export const isQuoteStatus = (k: string): k is QuoteStatus => QUOTE_STATUSES.some((s) => s.key === k);
export const quoteStatusLabel = (k: string) => QUOTE_STATUSES.find((s) => s.key === k)?.label ?? k;

/** The VAT rate of a new company in the UAE and Oman, until it sets its own. */
export const DEFAULT_VAT_PCT = 5;
export const DEFAULT_MARGIN_PCT = 10;
export const DEFAULT_VALID_DAYS = 7;
/** The term of a registered company about VAT; a company that is not registered leaves it out. */
const VAT_TERM = "Prices exclude VAT unless shown.";
export const withoutVatTerm = (terms: string): string =>
  terms
    .split(/\r?\n/)
    .filter((t) => t.trim() !== VAT_TERM)
    .join("\n");
export const DEFAULT_TERMS = [
  VAT_TERM,
  "Subject to stock availability at the time of order.",
  "Payment: as agreed on the confirmed order.",
].join("\n");

/**
 * Selling price per unit for a cost and a margin added on top of it: a whole unit from 100 up (3,599.64 → 3,600), to
 * the currency's decimals below that, so cheap goods keep their fils or baisa (1.925).
 */
export function sellPrice(cost: number, marginPct: number, dp: Dp): number {
  const p = cost * (1 + marginPct / 100);
  return p >= 100 ? Math.round(p) : roundMoney(p, dp);
}

/** The margin (added on top of cost) that a selling price gives, to one decimal. Null when there is no cost to compare with. */
export function marginOf(cost: number | null | undefined, price: number): number | null {
  if (cost == null || cost <= 0) return null;
  return Math.round(((price - cost) / cost) * 1000) / 10;
}

export interface Line {
  qty: number;
  unitPrice: number;
  /** Our cost per unit, when known. */
  cost?: number | null;
}

/** Quantity times price, rounded to the currency. */
export const lineTotal = (l: Pick<Line, "qty" | "unitPrice">, dp: Dp) => roundMoney(l.qty * l.unitPrice, dp);

export interface Totals {
  subtotal: number;
  vat: number;
  total: number;
  /** Cost of the lines that have one, and the subtotal of those same lines: profit = sold - cost. */
  cost: number | null;
  soldWithCost: number;
  profit: number | null;
  /** Lines without a cost (profit covers only the others). */
  unpriced: number;
}

export function totals(lines: Line[], vatPct: number, dp: Dp): Totals {
  const r = (n: number) => roundMoney(n, dp);
  const subtotal = r(lines.reduce((s, l) => s + lineTotal(l, dp), 0));
  // the same VAT rule as invoices (lib/tax/doc-tax.ts): the rate on the subtotal in fils or baisa, half away from zero
  const vat = fromMinor(pctOf(toMinor(subtotal, dp), vatPct), dp);
  const withCost = lines.filter((l) => l.cost != null);
  const cost = withCost.length ? r(withCost.reduce((s, l) => s + l.qty * (l.cost as number), 0)) : null;
  const soldWithCost = r(withCost.reduce((s, l) => s + lineTotal(l, dp), 0));
  return {
    subtotal,
    vat,
    total: r(subtotal + vat),
    cost,
    soldWithCost,
    profit: cost == null ? null : r(soldWithCost - cost),
    unpriced: lines.length - withCost.length,
  };
}

/** The cost columns a quote (and the order made from it) saves, so its profit can be worked out honestly later. */
export function costFields(t: Totals) {
  return { costTotal: t.cost, soldWithCost: t.cost == null ? null : t.soldWithCost, uncostedLines: t.unpriced };
}

export interface Profit {
  /** Sale minus cost of the lines that have a cost; null when no line has one. */
  profit: number | null;
  /** What those lines sell for. */
  soldWithCost: number;
  /** Some lines have no cost, so the profit covers only part of the sale. */
  partial: boolean;
  uncostedLines: number;
}

/**
 * Profit of a quote or order from its saved columns. Never subtotal - cost: a AED 10,000 quote with one AED 6,000 line
 * costing 5,000 and one AED 4,000 line with no cost made AED 1,000 on what we know, not 5,000.
 */
export function profitOf(r: { subtotal: number; costTotal: number | null; soldWithCost?: number | null; uncostedLines?: number | null }, dp: Dp): Profit {
  const uncostedLines = r.uncostedLines ?? 0;
  if (r.costTotal == null) return { profit: null, soldWithCost: 0, partial: false, uncostedLines };
  const soldWithCost = r.soldWithCost ?? r.subtotal;
  return { profit: roundMoney(soldWithCost - r.costTotal, dp), soldWithCost, partial: uncostedLines > 0, uncostedLines };
}

/** "valid until" day a number of days after a YYYY-MM-DD day. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day + "T00:00:00Z") + days * 86400_000).toISOString().slice(0, 10);
}

/** A sent quote past its date counts as expired (the stored status stays "sent" until someone acts). */
export function effectiveStatus(status: string, validUntil: string, today: string): string {
  return status === "sent" && validUntil < today ? "expired" : status;
}


function longDay(day: string): string {
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export { longDay };

export interface QuoteDoc {
  number: string;
  company: string;
  contact: string;
  validUntil: string;
  vatPct: number;
  /** Made while the company is not registered for VAT: no VAT line at all. */
  noVat?: boolean;
  items: { description: string; qty: number; unitPrice: number; section?: string; unit?: string }[];
  subtotal: number;
  vatAmount: number;
  total: number;
  preparedBy: string;
  brand: string;
}

/** Plain text for WhatsApp or an email body. */
export function quoteWhatsApp(q: QuoteDoc, c: CurrencyFormat): string {
  const m = (n: number) => money(n, c);
  const lines = [`*Quotation ${q.number}* - ${q.brand}`, `For: ${q.company}${q.contact ? ` (${q.contact})` : ""}`, ""];
  q.items.forEach((i, n) => {
    // project quotes: a heading each time the BOQ section changes
    if (i.section && i.section !== q.items[n - 1]?.section) lines.push(`*${i.section}*`);
    lines.push(`${n + 1}. ${i.description}`);
    lines.push(`   ${i.qty}${i.unit ? ` ${i.unit}` : ""} x ${m(i.unitPrice)} = ${m(lineTotal(i, c.decimals))}`);
  });
  lines.push("");
  if (!q.noVat) lines.push(`Subtotal: ${m(q.subtotal)}`);
  if (!q.noVat) lines.push(q.vatPct > 0 ? `VAT ${q.vatPct}%: ${m(q.vatAmount)}` : "VAT 0% (zero-rated)");
  lines.push(`*Total: ${m(q.total)}*`);
  lines.push("");
  lines.push(`Valid until ${longDay(q.validUntil)}. Subject to stock.`);
  if (q.preparedBy) lines.push(`Prepared by ${q.preparedBy}`);
  return lines.join("\n");
}
