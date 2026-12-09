/**
 * What a sale cost and how sure we are of it, in one place. The invoice and order pages, the reports, the overview and
 * the Claude connector all use these rules, so one sale never shows two different profits. No database here.
 *
 * A cost we do not know is never zero: it is "missing", and the sale then has no profit figure.
 */
import { round2 } from "@/lib/quotation";

export const COST_STATES = {
  final: { label: "Final", hint: "Every unit sold has its real cost" },
  part: { label: "Part billed", hint: "Some of the goods have no supplier bill yet" },
  estimated: { label: "Estimated", hint: "No supplier bill yet: the cost saved on the quote" },
  missing: { label: "No cost", hint: "No supplier bill and no estimate yet" },
  service: { label: "Service", hint: "No goods on this sale: only costs linked to it count" },
  project: { label: "Project", hint: "Costs are counted on the project, not on each invoice" },
} as const;
export type CostState = keyof typeof COST_STATES;

/** States whose profit may still change because goods were sold and not (fully) billed to us. */
export const isOpenCost = (s: CostState) => s === "part" || s === "estimated" || s === "missing";

export interface SaleFacts {
  /** The invoice before VAT, as issued and after credit notes. */
  subtotal: number;
  sale: number;
  project: boolean;
  /** Its product lines before VAT, and how much of that did not move item stock (typed by hand, or no stock kept). */
  goodsNet: number;
  typedNet: number;
  /** Stock units sold that still wait for a cost. */
  uncostedUnits: number;
  /** Cost of stock items sold, less returns. */
  stockCost: number;
  /** Goods bills linked to the sale that were charged to it (typed goods), less debit notes. */
  typedCost: number;
  /** Other costs linked to the sale: subcontractors, delivery. */
  direct: number;
  /** The cost saved on the order or quote, what part of the quote it covers, and the quote's total. */
  estimate: number | null;
  estimateCovers: number | null;
  quoteSubtotal: number | null;
  uncostedLines: number;
}

export interface SaleResult {
  state: CostState;
  /** Cost known so far, in the books or linked. */
  posted: number;
  /** The cost the profit uses: real when final, the estimate while it is one. Null: not known. */
  cost: number | null;
  /** The part of the sale the profit is about: less than the sale when the estimate leaves lines out. */
  base: number;
  /** The estimate leaves out lines with no cost. */
  partial: boolean;
  profit: number | null;
  /** Profit as a share of the sale. */
  margin: number | null;
  /** Goods sold whose cost is not final yet. */
  openGoods: number;
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 100 : null);

export function saleResult(f: SaleFacts): SaleResult {
  // after a credit note the goods are the same share of what is left
  const kept = f.subtotal > 0 ? f.sale / f.subtotal : 0;
  const goodsCost = round2(f.stockCost + f.typedCost);
  const posted = round2(goodsCost + f.direct);
  const openGoods = round2(f.goodsNet * kept);
  const done = (state: CostState, cost: number | null, base = f.sale, partial = false): SaleResult => {
    const profit = cost == null ? null : round2(base - cost);
    return { state, posted, cost, base, partial, profit, margin: profit == null ? null : pct(profit, base), openGoods: isOpenCost(state) ? openGoods : 0 };
  };
  if (f.project) return done("project", null);
  if (!(f.goodsNet > 0)) return done("service", posted);

  // credited in full: nothing is left to find a cost for
  if (!(f.sale > 0)) return done("final", posted);

  const stockWaits = f.uncostedUnits > 0;
  const typedWaits = f.typedNet > 0 && !(f.typedCost > 0);
  if (!stockWaits && !typedWaits && goodsCost > 0) return done("final", posted);

  // not final: an estimate stands in, never a cost we know is only part of it
  const state: CostState = goodsCost > 0 ? "part" : f.estimate != null && f.estimate > 0 ? "estimated" : "missing";
  if (f.estimate == null || !(f.estimate > 0)) return done(state, null);
  const estimate = round2(f.estimate * kept);
  const partial = f.uncostedLines > 0 && f.estimateCovers != null && !!f.quoteSubtotal;
  // more is already billed than the estimate: the estimate is no longer worth anything
  if (posted > estimate) return done(state, null);
  return partial ? done(state, estimate, round2((f.sale * (f.estimateCovers as number)) / (f.quoteSubtotal as number)), true) : done(state, estimate);
}
