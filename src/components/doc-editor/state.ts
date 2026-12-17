import type { PickedDeal } from "@/components/deal-picker";
import type { PickedCustomer } from "@/components/party-pickers";
import { lineTotal, netPrice, round2, totals } from "@/lib/quotation";
import { billTax, lineCost, MAX_ROUND_OFF } from "@/lib/purchases";
import { docTax, type DocTax } from "@/lib/tax/doc-tax";
import type { WaitingLine } from "@/lib/waiting-lines";

/**
 * The one model behind the document editor: a quote, a sales order, an invoice and a supplier bill are the same state,
 * and `type` decides which of it shows and what is saved. Pure (no React, no database): the editor, the draft preview and
 * the tests share it. Everything typed stays text until it is saved, so a draft brings back exactly what was typed.
 */

export const DOC_TYPES = ["quote", "order", "invoice", "bill", "po"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const isDocType = (v: unknown): v is DocType => DOC_TYPES.includes(v as DocType);
export const DOC_NAME: Record<DocType, string> = { quote: "quote", order: "sales order", invoice: "invoice", bill: "bill", po: "purchase order" };
/** A supplier bill or a purchase order: the supplier side, with unit costs. */
export const isPurchase = (type: DocType) => type === "bill" || type === "po";
export type LineKind = "product" | "service";

/** What the editor knows of a picked item's stock and cost (shown, never saved). */
export type LineStock = { trackStock: boolean; trackSerials: boolean; onHand: number; unit: string; avgCost?: number | null; purchasePrice?: number | null; reorderLevel?: number | null; /** A product typed by hand. */ oneOff?: boolean };

export interface DocLine {
  key: number;
  /** A heading: the lines after it print under its name. It has no amount. */
  heading?: boolean;
  name: string;
  /** More text under the name; null = none. */
  text: string | null;
  qty: string;
  /** The price before a discount (on a bill: the unit cost). */
  price: string;
  disc: string;
  taxCode: string;
  lineKind: LineKind;
  itemId: number | null;
  itemSku: string | null;
  stock: LineStock | null;
  serials: string;
  showSerials?: boolean;
  /** Our expected cost per unit. */
  cost: string;
  margin: string;
  supplierName: string;
  /** No supplier bill will come for it. */
  noCost?: boolean;
  /** Bill: an "other cost" category of its own ("" = the bill's), and the sold line it covers. */
  category: string;
  waits: WaitingLine | null;
}

/** What a project's invoice starts from: what was agreed and invoiced so far (before VAT), and its quote. */
export interface Billing {
  dealId: number;
  title: string;
  agreed: number;
  invoiced: number;
  /** `started`: already invoiced, in parts. */
  quote: { id: number; number: string; vatPct: number; started: boolean; lines: SavedLine[] } | null;
  /** An open sales order: the project is invoiced from it. */
  order: { id: number; number: string } | null;
}
/** One part of the agreed amount: a share in % or an amount in AED. */
export type Stage = { by: "pct" | "amount"; value: string };

export interface DocState {
  type: DocType;
  company: PickedCustomer | null;
  address: string;
  trn: string;
  contactId: number | null;
  ownerId: number | null;
  deal: PickedDeal | null;
  /** Invoice: a product sale or a project's invoice. */
  kind: "product" | "project";
  quote: { id: number; number: string } | null;
  /** Project invoice: it bills a part of the agreed amount, on one line. */
  stage: Stage | null;
  /** Invoice or bill date. */
  date: string;
  validUntil: string | null;
  /** Invoice: the delivery date when it is not the invoice date. */
  supplyDate: string;
  termsDays: number;
  /** Quote and order: one VAT rate for the whole document. */
  vatPct: number;
  customerRef: string;
  deliveryAddress: string;
  /** Inside the company only (quote, order, bill). */
  notes: string;
  /** Printed. Null until the page of that type fills in its default. */
  quoteTerms: string | null;
  invoiceNote: string | null;
  invoiceTerms: string | null;
  useAdvance: boolean;
  lines: DocLine[];
  /** Bill. */
  opening: boolean;
  supplierId: string;
  supplierRef: string;
  category: string;
  sale: string;
  autoSale: boolean;
  vatOverride: string;
  /** What the supplier rounded their total by, "-0.25"; "" = nothing. */
  roundOff: string;
  /** Not a tax invoice yet: it stays a draft until the real one comes. */
  proforma: boolean;
  freeLines: boolean;
  /** Purchase order: when the supplier delivers, and the note printed for them. */
  expectedOn: string;
  supplierNote: string;
  /** Bill: the purchase order it receives. */
  po: { id: number; number: string } | null;
}

export const num = (s: string): number => {
  const n = Number(s.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s.replace(/,/g, ""))) ? null : num(s));
const show = (n: number | null | undefined) => (n == null ? "" : String(n));
export const serialList = (s: string) =>
  s
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);

export const blankLine = (key: number, over: Partial<DocLine> = {}): DocLine => ({
  key,
  name: "",
  text: null,
  qty: "1",
  price: "",
  disc: "",
  taxCode: "SR",
  lineKind: "product",
  itemId: null,
  itemSku: null,
  stock: null,
  serials: "",
  cost: "",
  margin: "",
  supplierName: "",
  category: "",
  waits: null,
  ...over,
});

/** A sold line that waits for its supplier bill, as a bill line. */
export function lineOfWaiting(w: WaitingLine): Partial<DocLine> {
  const [name, ...rest] = w.description.split("\n");
  return { name, text: rest.length ? rest.join("\n") : null, qty: String(w.qty), itemId: w.itemId, itemSku: w.sku, stock: w.itemId ? { trackStock: false, trackSerials: w.trackSerials, onHand: 0, unit: "" } : null, waits: w };
}

export const blankDoc = (type: DocType, over: Partial<DocState> = {}): DocState => ({
  type,
  company: null,
  address: "",
  trn: "",
  contactId: null,
  ownerId: null,
  deal: null,
  kind: "product",
  quote: null,
  stage: null,
  date: "",
  validUntil: null,
  supplyDate: "",
  termsDays: 0,
  vatPct: 5,
  customerRef: "",
  deliveryAddress: "",
  notes: "",
  quoteTerms: null,
  invoiceNote: null,
  invoiceTerms: null,
  useAdvance: false,
  lines: [blankLine(1)],
  opening: false,
  supplierId: "",
  supplierRef: "",
  category: "cogs",
  sale: "",
  autoSale: false,
  vatOverride: "",
  roundOff: "",
  proforma: false,
  freeLines: false,
  expectedOn: "",
  supplierNote: "",
  po: null,
  ...over,
});

/** A saved line as the pages read it from the database. */
export interface SavedLine {
  description: string;
  qty: number;
  /** After any discount; a bill's unit cost. */
  unitPrice: number;
  listPrice?: number | null;
  discountPct?: number | null;
  section?: string;
  taxCode?: string;
  lineKind?: LineKind;
  itemId?: number | null;
  itemSku?: string | null;
  stock?: LineStock | null;
  serials?: string[];
  cost?: number | null;
  noCost?: boolean;
  supplierName?: string;
  category?: string | null;
}

/** Saved lines as editor lines: the first line of a description is the name, the rest its text; sections become headings. */
export function linesFrom(rows: readonly SavedLine[], firstKey = 1): DocLine[] {
  const out: DocLine[] = [];
  let key = firstKey;
  let section = "";
  for (const r of rows) {
    if ((r.section ?? "") !== section) {
      section = r.section ?? "";
      out.push(blankLine(key++, { heading: true, name: section }));
    }
    const [name, ...rest] = r.description.split("\n");
    const discounted = r.discountPct && r.listPrice != null && netPrice(r.listPrice, r.discountPct) === r.unitPrice;
    out.push(
      blankLine(key++, {
        name,
        text: rest.length ? rest.join("\n") : null,
        qty: String(r.qty),
        price: String(discounted ? r.listPrice : r.unitPrice),
        disc: discounted ? String(r.discountPct) : "",
        taxCode: r.taxCode ?? "SR",
        lineKind: r.lineKind ?? "product",
        itemId: r.itemId ?? null,
        itemSku: r.itemSku ?? null,
        stock: r.stock ?? null,
        serials: (r.serials ?? []).join("\n"),
        cost: show(r.cost),
        margin: show(marginOfPrice(r.cost, r.unitPrice)),
        noCost: r.noCost,
        supplierName: r.supplierName ?? "",
        category: r.category ?? "",
      }),
    );
  }
  return out;
}

export const isEmpty = (l: DocLine) => !l.heading && !l.name.trim() && !l.itemId && !num(l.price) && !l.text?.trim();
/** The unit price after the line's discount: what is saved, printed and posted. */
export const net = (l: Pick<DocLine, "price" | "disc">) => netPrice(num(l.price), num(l.disc));
export const description = (l: Pick<DocLine, "name" | "text">) => [l.name.replace(/\s+/g, " ").trim(), l.text?.trim()].filter(Boolean).join("\n");
/** The lines that will be saved: described, with a quantity. */
const real = (s: DocState) => s.lines.filter((l) => !l.heading && description(l) && num(l.qty) > 0);

/** What we keep of each dirham sold, in %: the same way the document's total shows it. */
export function marginOfPrice(cost: number | null | undefined, price: number): number | null {
  if (cost == null || !(cost > 0) || !(price > 0)) return null;
  return Math.round(((price - cost) / price) * 1000) / 10;
}
/** The price (whole dirhams) that keeps a margin, before the line's discount. */
export function priceForMargin(cost: number, marginPct: number, disc = 0): number | null {
  if (!(cost > 0) || marginPct >= 100 || disc >= 100) return null;
  return Math.round(cost / (1 - marginPct / 100) / (1 - disc / 100));
}

/** Typing a cost, a margin, a price or a discount keeps the other figures of the line in step. */
export function withCost(l: DocLine, cost: string, markupPct: number): DocLine {
  const c = numOrNull(cost);
  if (c == null || c <= 0) return { ...l, cost, margin: "" };
  // no price yet: the usual margin on top of the cost (Sales › Settings); a price there keeps its margin
  const price = !num(l.price) ? Math.round((c * (1 + markupPct / 100)) / (1 - Math.min(num(l.disc), 99) / 100)) : l.margin.trim() ? priceForMargin(c, num(l.margin), num(l.disc)) : num(l.price);
  const next = { ...l, cost, price: show(price ?? num(l.price)) };
  return { ...next, margin: l.margin.trim() && num(l.price) ? l.margin : show(marginOfPrice(c, net(next))) };
}
export function withMargin(l: DocLine, margin: string): DocLine {
  const price = margin.trim() && numOrNull(l.cost) ? priceForMargin(num(l.cost), num(margin), num(l.disc)) : null;
  return { ...l, margin, ...(price != null ? { price: String(price) } : {}) };
}
export function withPrice(l: DocLine, patch: { price?: string; disc?: string }): DocLine {
  const next = { ...l, ...patch };
  return { ...next, margin: show(marginOfPrice(numOrNull(next.cost), net(next))) };
}

/** What a line costs us, as far as it is known: the stock's average, the last purchase price, or the cost typed on the line. */
export function costOf(type: DocType, l: DocLine): number | null {
  if (type === "invoice" && l.stock) {
    if (l.stock.avgCost && l.stock.avgCost > 0) return l.stock.avgCost;
    if (l.stock.purchasePrice != null) return l.stock.purchasePrice;
  }
  return numOrNull(l.cost);
}

/** Everything on a project invoice is sold as a service. */
export const kindOf = (s: Pick<DocState, "type" | "kind">, l: DocLine): LineKind => (s.type === "invoice" && s.kind === "project" ? "service" : l.lineKind);
const codeOf = (s: DocState, l: DocLine) => (s.type === "invoice" || s.type === "po" ? l.taxCode : s.type === "bill" ? (s.opening ? "OS" : l.taxCode) : s.vatPct > 0 ? "SR" : "ZR");
/** Bill: what a line is booked as. */
export const categoryOf = (s: Pick<DocState, "category">, l: Pick<DocLine, "itemId" | "category" | "waits">) => (l.itemId ? s.category : l.waits ? "cogs" : l.category || s.category);

/** The heading each line stands under. */
function sections(s: DocState): Map<number, string> {
  const out = new Map<number, string>();
  let now = "";
  for (const l of s.lines) {
    if (l.heading) now = l.name.trim();
    else out.set(l.key, now);
  }
  return out;
}

export interface SaleLine {
  description: string;
  qty: number;
  unitPrice: number;
  listPrice: number | null;
  discountPct: number | null;
  section: string;
  lineKind: LineKind;
  taxCode: string;
  itemId: number | null;
  cost: number | null;
  noCost: boolean;
  supplierName: string;
  serials: string[];
}

/** The lines of a quote, order or invoice, as saved and printed. `moves`: its item lines take stock, so serial numbers count. */
export function saleLines(s: DocState, moves = true): SaleLine[] {
  const under = sections(s);
  return real(s).map((l) => ({
    description: description(l),
    qty: round2(num(l.qty)),
    unitPrice: net(l),
    listPrice: num(l.disc) ? num(l.price) : null,
    discountPct: num(l.disc) || null,
    section: under.get(l.key) ?? "",
    lineKind: kindOf(s, l),
    taxCode: codeOf(s, l),
    itemId: l.itemId,
    cost: numOrNull(l.cost),
    noCost: !l.itemId && !!l.noCost,
    supplierName: l.supplierName,
    serials: moves && l.itemId && l.stock?.trackStock ? serialList(l.serials) : [],
  }));
}

/** The lines of a supplier bill, as saved. */
export function billLines(s: DocState) {
  return real(s).map((l) => ({
    description: description(l),
    qty: num(l.qty),
    unitCost: num(l.price),
    taxCode: codeOf(s, l),
    itemId: s.opening ? null : l.itemId,
    orderLineId: s.opening ? null : (l.waits?.orderLineId ?? null),
    category: s.opening || l.itemId || categoryOf(s, l) === s.category ? null : categoryOf(s, l),
    serials: !s.opening && l.itemId && l.stock && (l.stock.trackStock || l.stock.trackSerials) ? serialList(l.serials) : [],
  }));
}

export const lineAmount = (s: DocState, l: DocLine) => (isPurchase(s.type) ? lineCost({ qty: num(l.qty), unitCost: num(l.price) }) : lineTotal({ qty: num(l.qty), unitPrice: net(l) }));

/** Bill: the supplier's rounding, part of the total. An opening balance has none. */
export const roundOffOf = (s: Pick<DocState, "type" | "opening" | "roundOff">) => (s.type === "bill" && !s.opening ? round2(num(s.roundOff)) : 0);

export interface DocSums {
  tax: Pick<DocTax, "parts" | "subtotal" | "vat" | "total" | "vatPct" | "selfAssessed">;
  lines: number;
  units: number;
  /** Before discounts, and what they take off. */
  gross: number;
  discount: number;
  /** Known cost of the lines that have one, and what those lines sell for. Null: no line has one. */
  cost: number | null;
  soldWithCost: number;
  uncosted: number;
  profit: number | null;
  marginPct: number | null;
}

export function sums(s: DocState): DocSums {
  const rows = real(s);
  const bill = isPurchase(s.type);
  const lines = saleLines(s);
  const billed = bill ? billTax(billLines(s), s.type === "bill" && !s.opening && s.vatOverride.trim() ? num(s.vatOverride) : null) : null;
  const tax = billed ? { ...billed, total: round2(billed.total + roundOffOf(s)) } : s.type === "invoice" ? docTax(lines.map((l) => ({ net: lineTotal(l), code: l.taxCode }))) : quoteTax(s, lines);
  const gross = bill ? tax.subtotal : round2(rows.reduce((n, l) => n + lineTotal({ qty: num(l.qty), unitPrice: num(l.price) }), 0));
  const costed = bill ? [] : rows.filter((l) => costOf(s.type, l) != null);
  const cost = costed.length ? round2(costed.reduce((n, l) => n + num(l.qty) * (costOf(s.type, l) as number), 0)) : null;
  const soldWithCost = round2(costed.reduce((n, l) => n + lineAmount(s, l), 0));
  const profit = cost == null ? null : round2(soldWithCost - cost);
  return {
    tax,
    lines: rows.length,
    units: round2(rows.reduce((n, l) => n + num(l.qty), 0)),
    gross,
    discount: round2(gross - tax.subtotal),
    cost,
    soldWithCost,
    uncosted: bill ? 0 : rows.filter((l) => costOf(s.type, l) == null && kindOf(s, l) === "product" && !l.noCost && num(l.price) > 0).length,
    profit,
    marginPct: profit != null && soldWithCost > 0 ? Math.round((profit / soldWithCost) * 1000) / 10 : null,
  };
}

/** A quote's VAT, worked out the way saveQuote does. */
function quoteTax(s: DocState, lines: SaleLine[]) {
  const t = totals(lines, s.vatPct);
  return { parts: lines.length ? [{ code: s.vatPct > 0 ? "SR" : "ZR", net: t.subtotal, tax: t.vat, selfAssessed: 0 }] : [], subtotal: t.subtotal, vat: t.vat, total: t.total, vatPct: s.vatPct, selfAssessed: 0 };
}

export interface DocRules {
  /** Product sales are picked from Items, never typed. */
  itemsOnly: boolean;
  /** Our TRN: no tax invoice without it. */
  ourTrn: string;
  /** Item lines move stock on documents dated from this day. */
  stockStart: string | null;
  targetMargin: number;
  /** A saved document is being changed. */
  edit?: boolean;
  /** What the customer owes now and their limit. */
  owed?: number;
  creditLimit?: number | null;
  /** A new project invoice: what was agreed and what is invoiced already. */
  billing?: Pick<Billing, "agreed" | "invoiced"> | null;
}

export interface DocCheck {
  /** stop: it cannot be saved yet. warn: look at it. info: only a hint. */
  tone: "ok" | "stop" | "warn" | "info";
  text: string;
}

/** Document checks: what still stops it from being saved comes first in `why`. */
export function checks(s: DocState, r: DocRules): { list: DocCheck[]; why: string | null } {
  const list: DocCheck[] = [];
  const t = sums(s);
  const rows = real(s);
  const need = (ok: boolean, done: string, todo: string) => list.push(ok ? { tone: "ok", text: done } : { tone: "stop", text: todo });
  const stop = (bad: boolean, text: string) => bad && list.push({ tone: "stop", text });
  const warn = (bad: boolean, text: string) => bad && list.push({ tone: "warn", text });
  const project = s.type === "invoice" && s.kind === "project";

  const purchase = isPurchase(s.type);
  if (purchase) {
    need(!!s.supplierId, "Supplier selected", "Pick the supplier");
    if (s.type === "bill" && !s.opening) need(!!s.supplierRef.trim(), "Their invoice number is in", "Type their invoice number");
  } else need(!!s.company, "Customer selected", "Pick the customer");
  if (s.type === "po") {
    stop(!s.date, "Pick the order date");
    stop(!!s.expectedOn && !!s.date && s.expectedOn < s.date, "Delivery is expected before the order date");
  }
  if (s.type === "invoice") {
    stop(!r.ourTrn, "Our TRN is not set (Admin › Settings)");
    stop(project && !s.deal, "Pick the project");
    stop(!s.date, "Pick the invoice date");
    stop(!!s.company && !s.address.trim(), "Add the customer's address");
  }
  if (s.type === "quote" || s.type === "order") stop(!s.ownerId, "Pick the salesperson");
  if (s.type === "quote") stop(!s.validUntil, "Pick the valid-until date");
  need(rows.length > 0 && t.tax.total > 0, `${rows.length} line${rows.length === 1 ? "" : "s"}`, rows.length ? "Add a price" : purchase ? "Add at least one priced line" : "Add at least one item");
  if (s.type === "quote" || s.type === "order") stop(rows.length > 0 && t.tax.total > 0 && rows.some((l) => !(net(l) > 0)), "Every line needs a price");
  stop(rows.some((l) => description(l).length > 500), "A line's text is longer than 500 letters");
  stop(s.lines.some((l) => num(l.disc) < 0 || num(l.disc) >= 100), "A discount must be from 0 to 99%");
  stop(s.lines.some((l) => serialList(l.serials).length > num(l.qty)), "A line has more serial numbers than its quantity");
  if (s.type === "invoice" && r.itemsOnly && !project) stop(rows.some((l) => !l.itemId), "Pick every line from Items");
  if (s.type === "bill" && !s.opening) {
    const free = rows.some((l) => categoryOf(s, l) === "cogs" && !(num(l.price) > 0));
    stop(free && !s.freeLines && t.tax.total > 0, "A goods line has no cost");
    stop(s.proforma, "This is a proforma: wait for the tax invoice");
    stop(Math.abs(roundOffOf(s)) > MAX_ROUND_OFF, `Round-off is AED ${MAX_ROUND_OFF} at most`);
  }

  if (!purchase && rows.length) {
    if (s.type === "invoice") list.push({ tone: "ok", text: "VAT code on every line" });
    const below = rows.filter((l) => (costOf(s.type, l) ?? 0) > 0 && net(l) > 0 && net(l) < (costOf(s.type, l) as number)).length;
    warn(below > 0, `${below} line${below === 1 ? " is" : "s are"} priced below cost`);
    warn(!below && t.marginPct != null && t.marginPct < r.targetMargin, `Margin below target (${t.marginPct}% < ${r.targetMargin}%)`);
    if (s.type === "invoice" && r.stockStart && s.date >= r.stockStart && !project) {
      const short = rows.filter((l) => l.itemId && l.stock?.trackStock && !l.stock.oneOff && num(l.qty) > l.stock.onHand).length;
      warn(short > 0, `${short} line${short === 1 ? "" : "s"} sold before buying: the cost comes with the supplier bill`);
    }
    if (project && r.billing && r.billing.agreed > 0) {
      const over = round2(r.billing.invoiced + t.tax.subtotal - r.billing.agreed);
      warn(over > 0, `AED ${over.toLocaleString("en-US", { minimumFractionDigits: 2 })} more than agreed for this project`);
    }
    if (project && !r.edit && r.stockStart && s.date >= r.stockStart) {
      const shelf = rows.filter((l) => l.itemId && l.stock?.trackStock && l.stock.onHand > 0).length;
      if (shelf) list.push({ tone: "info", text: `${shelf} item${shelf === 1 ? " is" : "s are"} in office stock. If used here, press Stock used on the project after saving` });
    }
    // a limit counts what they owe now and this document
    if (r.creditLimit != null && (s.type === "invoice" || s.type === "order") && !r.edit) warn(round2((r.owed ?? 0) + t.tax.total) > r.creditLimit, "Over the customer's credit limit");
    if (s.type !== "quote" && !s.customerRef.trim()) list.push({ tone: "info", text: "Customer PO / LPO is empty (optional)" });
  }
  return { list, why: list.find((c) => c.tone === "stop")?.text ?? null };
}

/**
 * The same document as another type (the Quote | Sales order | Invoice tabs): the customer, the deal and every line stay.
 * `note`: what could not come along, in words.
 */
export function convert(s: DocState, to: DocType): { state: DocState; note: string | null } {
  const wasInvoice = s.type === "invoice";
  if (to === "invoice" && !wasInvoice) {
    const code = s.vatPct > 0 ? "SR" : "ZR";
    return { state: { ...s, type: to, date: "", lines: s.lines.map((l) => ({ ...l, taxCode: code })) }, note: null };
  }
  if (wasInvoice && to !== "invoice") {
    const codes = new Set(real(s).map((l) => l.taxCode));
    const project = s.kind === "project";
    const vatPct = codes.size === 0 || codes.has("SR") ? 5 : 0;
    return {
      state: { ...s, type: to, kind: "product", deal: project ? null : s.deal, quote: null, stage: null, vatPct, useAdvance: false, lines: s.lines.map((l) => (l.cost || !l.stock ? l : { ...l, cost: show(costOf("invoice", l)) })) },
      note: codes.size > 1 || [...codes].some((c) => c === "EX" || c === "OS") ? `A ${DOC_NAME[to]} has one VAT rate: ${vatPct}% is used for every line.` : project ? "A project is quoted from its BOQ, so the project was left out." : null,
    };
  }
  return { state: { ...s, type: to }, note: null };
}

/* ---------- a project's invoice: the whole quote, a part, or lines of its own ---------- */

/** What a part comes to. The last share takes exactly what is left. */
export function stageAmount(b: Pick<Billing, "agreed" | "invoiced">, stage: Stage): number {
  const left = round2(b.agreed - b.invoiced);
  const value = num(stage.value);
  const part = stage.by === "pct" ? round2((b.agreed * value) / 100) : round2(value);
  return stage.by === "pct" && Math.abs(part - left) < 0.05 ? left : part;
}
/** "50% advance, quotation ZQ-2026-0020". */
export function stageName(b: Billing, stage: Stage): string {
  const part = stageAmount(b, stage);
  const what = b.invoiced <= 0 ? (part >= b.agreed ? "payment" : "advance") : part >= round2(b.agreed - b.invoiced) ? "final payment" : "progress payment";
  const name = stage.by === "pct" && num(stage.value) ? `${num(stage.value)}% ${what}` : what[0].toUpperCase() + what.slice(1);
  return `${name}, ${b.quote ? `quotation ${b.quote.number}` : b.title}`;
}
const codeFor = (s: DocState, b: Billing) => ((b.quote?.vatPct ?? s.vatPct) > 0 ? "SR" : "ZR");

/** The invoice as one line for a part of the agreed amount. A line text the person changed stays. */
export function billStage(s: DocState, b: Billing, stage: Stage): DocState {
  const old = s.stage && s.lines[0]?.name !== stageName(b, s.stage) ? s.lines[0] : null;
  const line = blankLine(1, { ...(s.stage ? s.lines[0] : { taxCode: codeFor(s, b) }), key: 1, name: old?.name || stageName(b, stage), price: String(stageAmount(b, stage) || ""), qty: "1", disc: "", lineKind: "service" });
  return { ...s, stage, quote: b.quote ? { id: b.quote.id, number: b.quote.number } : null, lines: [line] };
}
/** The invoice with every line of the quote. */
export const billWhole = (s: DocState, b: Billing): DocState => ({ ...s, stage: null, quote: { id: b.quote!.id, number: b.quote!.number }, lines: linesFrom(b.quote!.lines.map((l) => ({ ...l, taxCode: codeFor(s, b) }))) });
/** What is left, as a share when it is a round one. */
export function restStage(b: Pick<Billing, "agreed" | "invoiced">): Stage {
  const left = round2(b.agreed - b.invoiced);
  const pct = round2((left / b.agreed) * 100);
  return Number.isInteger(pct) ? { by: "pct", value: String(pct) } : { by: "amount", value: String(left) };
}
/** A new project invoice: the whole quote, or what is left once a part is invoiced. Otherwise lines of its own. */
export function startBilling(s: DocState, b: Billing | null): DocState {
  if (!b || b.order || !(b.agreed > 0)) return s;
  if (b.invoiced <= 0) return b.quote && !b.quote.started ? billWhole(s, b) : s;
  return b.agreed > b.invoiced ? billStage(s, b, restStage(b)) : s;
}

/** A copy to start a new document from: nothing that belongs to the old one alone. */
export const duplicate = (s: DocState): DocState => ({ ...s, quote: null, stage: null, date: "", validUntil: null, supplyDate: "", customerRef: "", supplierRef: "", sale: "", autoSale: false, vatOverride: "", roundOff: "", proforma: false, expectedOn: "", po: null, useAdvance: false, lines: s.lines.map((l) => ({ ...l, serials: "", showSerials: false, waits: null, itemId: l.waits ? null : l.itemId, itemSku: l.waits ? null : l.itemSku })) });

/** Empty in a draft because the person cleared it, not because another type has no such field. */
const CLEARED = new Set<keyof DocState>(["company", "deal", "quote", "contactId", "stage"]);

/** A draft over the page's fresh defaults: what the draft leaves empty (another type's fields) keeps the default. */
export function restore(initial: DocState, data: unknown): DocState {
  if (!data || typeof data !== "object") return initial;
  const d = data as Partial<DocState>;
  const out = { ...initial } as unknown as Record<string, unknown>;
  for (const k of Object.keys(initial) as (keyof DocState)[]) {
    const v = d[k];
    if (v === null && CLEARED.has(k)) out[k] = null;
    if (k === "type" || k === "lines" || v == null || (k === "date" && v === "") || typeof v !== typeof (initial[k] ?? v)) continue;
    out[k] = v;
  }
  const lines = Array.isArray(d.lines) ? d.lines.filter((l) => l && typeof l === "object").map((l, i) => blankLine(i + 1, { ...l, key: i + 1 })) : [];
  return { ...(out as unknown as DocState), lines: lines.length ? lines : initial.lines };
}

/** Rows pasted from Excel: text, then quantity, unit price and (when there) our cost. A header row is skipped. */
export function pastedLines(text: string): { name: string; qty: string; price: string; cost: string }[] {
  const number = (c: string | undefined) => {
    const n = (c ?? "").replace(/AED|,|\s/gi, "");
    return n !== "" && Number.isFinite(Number(n)) && Number(n) >= 0 ? String(round2(Number(n))) : "";
  };
  return text
    .split(/\r?\n/)
    .map((row) => row.split("\t").map((c) => c.trim().replace(/^"|"$/g, "")))
    .filter((c) => c.some(Boolean))
    .flatMap((cells) => {
      // a leading row number is not the product
      const c = cells.length > 2 && /^\d{1,3}$/.test(cells[0]) && !number(cells[1]) ? cells.slice(1) : cells;
      const at = c.findIndex((x, i) => i > 0 && number(x) !== "");
      const name = c.slice(0, at < 0 ? c.length : at).filter(Boolean).join(", ").slice(0, 400);
      if (!name || (at < 0 && c.length > 1 && /^(item|description|product|particulars)/i.test(name))) return [];
      return [{ name, qty: at < 0 ? "1" : number(c[at]) || "1", price: at < 0 ? "" : number(c[at + 1]), cost: at < 0 ? "" : number(c[at + 2]) }];
    });
}
