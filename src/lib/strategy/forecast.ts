/**
 * Next month's sales forecast and "what to push", as plain arithmetic on figures the other apps already keep. Pure: no
 * database, so tests/strategy-forecast.test.ts can check every rule. Every number carries the sentence that explains it,
 * because founders must be able to check the forecast, not trust a black box.
 *
 * Sales here = invoiced sales before VAT, less credit notes (the same figure as Accounts).
 */

/** A conversion rate measured from our own records, or a stated assumption while there are too few of them. */
export interface Rate {
  value: number;
  /** True when it comes from at least MIN_BASIS of our own cases. */
  measured: boolean;
  /** How many cases it was measured on. */
  basis: number;
}

export const MIN_BASIS = 8;

/** yes / all, or the fallback while fewer than MIN_BASIS cases exist. */
export function rate(yes: number, all: number, fallback: number): Rate {
  if (all >= MIN_BASIS) return { value: yes / all, measured: true, basis: all };
  return { value: fallback, measured: false, basis: all };
}

/**
 * Chance that an open deal with no quote waiting turns into an invoice, by stage. Starting assumptions (common B2B
 * pipeline weights), shown as such on the page. Deals with a waiting quote are counted through the quote instead.
 */
export const STAGE_WEIGHT: Record<string, number> = { new: 0.05, contacted: 0.1, requirement: 0.2, sourcing: 0.3, quoted: 0.45, negotiation: 0.65 };

/** Assumed share of a quote's value that is won, until enough quotes have been answered. */
export const QUOTE_WIN_FALLBACK = 0.3;
/** Share of confirmed orders not yet invoiced that is invoiced in the coming month. */
export const ORDER_INVOICE_SHARE = 0.9;

export interface OpenDeal {
  stage: string;
  value: number | null;
  expectedClose: string | null;
  /** It already has a quote waiting for an answer: counted with the quotes, not here. */
  quoted: boolean;
}

export interface ForecastInput {
  /** The month forecast, YYYY-MM. */
  month: string;
  /** Sales of the full months before it (oldest first); months with no sales are 0. */
  history: { month: string; sales: number }[];
  /** Confirmed orders not invoiced yet, before VAT. */
  toInvoice: number;
  /** Quotes sent and waiting for an answer, before VAT. */
  waitingQuotes: number;
  quoteWin: Rate;
  deals: OpenDeal[];
}

export interface ForecastPart {
  key: "orders" | "quotes" | "deals" | "trend";
  label: string;
  value: number;
  how: string;
}

export interface Forecast {
  month: string;
  low: number;
  likely: number;
  high: number;
  /** From what is in the pipeline today. */
  pipeline: number;
  /** The average of the last three full months; null with fewer than three months of history. */
  trend: number | null;
  parts: ForecastPart[];
  /** How the likely figure was put together, in one sentence. */
  method: string;
  /** Plain warnings: assumptions in use, thin history. */
  notes: string[];
}

const r0 = (n: number) => Math.round(n);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const aed = (n: number) => `AED ${Math.round(n).toLocaleString("en-US")}`;

/** When an open deal is likely to close, as a share of its chance that lands in the forecast month. */
export function timing(expectedClose: string | null, month: string): number {
  if (!expectedClose) return 0.25; // no date: most deals take more than a month
  const m = expectedClose.slice(0, 7);
  if (m === month) return 1;
  if (m < month) return 0.5; // its date has passed and it is still open: it may still close
  return 0;
}

export function forecastMonth(f: ForecastInput): Forecast {
  const notes: string[] = [];
  const orders = f.toInvoice * ORDER_INVOICE_SHARE;
  const quotes = f.waitingQuotes * f.quoteWin.value;
  let deals = 0;
  let dealCount = 0;
  for (const d of f.deals) {
    if (d.quoted || !d.value) continue;
    const w = (STAGE_WEIGHT[d.stage] ?? 0) * timing(d.expectedClose, f.month);
    if (w > 0) {
      deals += d.value * w;
      dealCount++;
    }
  }
  const parts: ForecastPart[] = [
    { key: "orders", label: "Orders to invoice", value: r0(orders), how: `${aed(f.toInvoice)} of confirmed orders not invoiced yet × ${pct(ORDER_INVOICE_SHARE)}` },
    {
      key: "quotes",
      label: "Quotes waiting",
      value: r0(quotes),
      how: `${aed(f.waitingQuotes)} of quotes waiting × ${pct(f.quoteWin.value)} ${f.quoteWin.measured ? `win rate (from our last ${f.quoteWin.basis} answered quotes)` : "assumed win rate (too few answered quotes to measure yet)"}`,
    },
    { key: "deals", label: "Open deals", value: r0(deals), how: `${dealCount} open deal${dealCount === 1 ? "" : "s"} with no quote yet, each × its stage chance × how likely it closes that month` },
  ];
  const pipeline = r0(orders + quotes + deals);
  // months before the first sale are before the portal was used: they are not a trend of zero
  const since = f.history.findIndex((h) => h.sales > 0);
  const full = since < 0 ? [] : f.history.slice(since).slice(-3);
  const trend = full.length >= 3 ? r0(full.reduce((s, h) => s + h.sales, 0) / 3) : null;
  if (trend != null) parts.push({ key: "trend", label: "Recent average", value: trend, how: `Average sales of ${full.map((h) => h.month).join(", ")}` });

  const likely = trend == null ? pipeline : r0((pipeline + trend) / 2);
  const method =
    trend == null
      ? "From the pipeline only: there are fewer than three full months of sales in the portal to show a trend."
      : "Half from what is in the pipeline today, half from the average of the last three months.";
  // the orders part is close to certain; the rest is what can swing
  const sure = Math.min(r0(orders), likely);
  const low = r0(sure + (likely - sure) * 0.5);
  const high = r0(sure + (likely - sure) * 1.5);
  if (!f.quoteWin.measured) notes.push(`The quote win rate is an assumption (${pct(QUOTE_WIN_FALLBACK)}) until ${MIN_BASIS} quotes have been answered; ${f.quoteWin.basis} so far.`);
  notes.push("Stage chances for open deals are starting assumptions; they will be measured once enough deals have closed.");
  if (f.history.filter((h) => h.sales > 0).length < 6) notes.push("Less than six months of sales history in the portal: treat the forecast as a rough guide.");
  return { month: f.month, low, likely, high, pipeline, trend, parts, method, notes };
}

export interface PushInput {
  /** Monthly sales target before VAT; null = none set. */
  target: number | null;
  likely: number;
  /** Average value of the quotes we win. */
  avgQuote: number | null;
  quoteWin: Rate;
  /** Quotes sent per call made, over the last 90 days; null when nothing was measured. */
  quotesPerCall: number | null;
  /** Working weeks in the month. */
  weeks?: number;
}

export interface PushPlan {
  target: number | null;
  /** Target − likely; below zero = ahead. Null without a target. */
  gap: number | null;
  quotes: number | null;
  quotesPerWeek: number | null;
  calls: number | null;
  callsPerDay: number | null;
  /** The plan in words. */
  text: string;
}

/** Turns the gap to the target into work: how many more quotes, and calls, at our own conversion rates. */
export function pushPlan(p: PushInput): PushPlan {
  const weeks = p.weeks ?? 4.3;
  if (p.target == null || p.target <= 0) return { target: null, gap: null, quotes: null, quotesPerWeek: null, calls: null, callsPerDay: null, text: "Set a monthly sales target in Strategy settings to see how much to push." };
  const gap = r0(p.target - p.likely);
  if (gap <= 0) return { target: p.target, gap, quotes: 0, quotesPerWeek: 0, calls: 0, callsPerDay: 0, text: `The forecast is ${aed(-gap)} above the target: keep the current pace and close what is open.` };
  if (!p.avgQuote || p.avgQuote <= 0 || p.quoteWin.value <= 0)
    return { target: p.target, gap, quotes: null, quotesPerWeek: null, calls: null, callsPerDay: null, text: `${aed(gap)} short of the target. There are no won quotes yet to work out how many quotes that takes.` };
  const quotes = Math.ceil(gap / (p.avgQuote * p.quoteWin.value));
  const quotesPerWeek = Math.ceil(quotes / weeks);
  const calls = p.quotesPerCall && p.quotesPerCall > 0 ? Math.ceil(quotes / p.quotesPerCall) : null;
  const callsPerDay = calls == null ? null : Math.ceil(calls / (weeks * 5));
  const text =
    `${aed(gap)} short of the target. At ${pct(p.quoteWin.value)} won and ${aed(p.avgQuote)} per won quote, that is about ${quotes} more quote${quotes === 1 ? "" : "s"} (${quotesPerWeek} a week)` +
    (calls == null ? "." : `, which at our rate of ${p.quotesPerCall!.toFixed(2)} quotes per call means about ${calls} more calls (${callsPerDay} a working day).`);
  return { target: p.target, gap, quotes, quotesPerWeek, calls, callsPerDay, text };
}

/** Change against a base, as a share; null when the base is zero or missing. */
export function change(now: number | null, base: number | null): number | null {
  if (now == null || base == null || base === 0) return null;
  return (now - base) / Math.abs(base);
}

/** Next month after YYYY-MM. */
export function nextMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

/** The month before YYYY-MM. */
export function prevMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
}

/**
 * Eazytime is billed yearly: a customer is active while their last Eazytime invoice is under a year old (plus 30 days'
 * grace to renew), churned when it is older than that. MRR = the yearly fees of active customers ÷ 12.
 */
export interface EazyBill {
  customerId: number;
  day: string;
  amount: number;
}

export interface EazyState {
  active: number;
  /** Yearly value of the active customers' latest invoices. */
  arr: number;
  mrr: number;
  /** Customers whose year ended over 30 days ago without a new invoice, in the last 12 months. */
  churned: number;
  /** Renewals falling due in the given month: customers and their last yearly fee. */
  renewals: { customers: number; value: number };
}

const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

export function eazytime(bills: EazyBill[], today: string, renewMonth: string): EazyState {
  const last = new Map<number, EazyBill>();
  for (const b of bills) {
    const cur = last.get(b.customerId);
    if (!cur || b.day > cur.day) last.set(b.customerId, b);
  }
  let active = 0;
  let arr = 0;
  let churned = 0;
  const renewals = { customers: 0, value: 0 };
  for (const b of last.values()) {
    const due = addDays(b.day, 365);
    const lapsed = addDays(b.day, 395);
    if (lapsed >= today) {
      active++;
      arr += b.amount;
    } else if (lapsed >= addDays(today, -365)) churned++;
    if (due.slice(0, 7) === renewMonth) {
      renewals.customers++;
      renewals.value += b.amount;
    }
  }
  return { active, arr: r0(arr), mrr: r0(arr / 12), churned, renewals: { customers: renewals.customers, value: r0(renewals.value) } };
}
