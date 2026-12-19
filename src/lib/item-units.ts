/**
 * Units of an item in one place. An item has its own unit (a piece, a bag, a metre): stock and cost are always counted in
 * it. It can also be bought and sold in bigger ones (a carton of 24), each with its own price and barcode. A document line
 * keeps the unit it used and how many of the item's own that is, so changing the item later never changes an old paper.
 * Pure: the forms, the actions and the stock engine use the same rules.
 */
import { exact, roundMoney, roundQty, type Dp } from "./money";

/** A bigger unit of an item, as it is kept (items.units). */
export interface ItemUnit {
  name: string;
  /** How many of the item's own unit are in one. */
  per: number;
  /** Empty: the item's own price times `per`. */
  salePrice: number | null;
  purchasePrice: number | null;
  barcode: string;
}

/** A unit a line can be in, with its prices: the item's own first (per 1), then the bigger ones. */
export interface UnitChoice {
  name: string;
  per: number;
  salePrice: number | null;
  purchasePrice: number | null;
}

/** The unit of a document line. Drafts and lines from before units have neither: the item's own. */
export interface LineUnit {
  unit?: string;
  unitPer?: number;
}

/**
 * What a line moves in the item's own unit. A part of a carton is typed with three decimals (10 of 24 is 0.417), which is
 * a hair off the real count; within that hair of a whole number, the whole number is meant.
 */
export function baseQty(l: { qty: number } & LineUnit): number {
  const per = l.unitPer ?? 1;
  if (per === 1) return roundQty(l.qty);
  const n = l.qty * per;
  const whole = Math.round(n);
  return Math.abs(n - whole) <= per * 0.0005 + 1e-9 ? whole : roundQty(n);
}

/**
 * An amount counted in the item's own unit, said in the unit of its line when it comes out even (48 pieces: 2 cartons),
 * otherwise in the item's own (10 pieces stay 10 pieces).
 */
export function asUnit(base: number, l: { unit: string; unitPer: number }, own: string): { qty: number; unit: string; unitPer: number } {
  const n = roundQty(base / l.unitPer);
  return Math.abs(n * l.unitPer - base) < 1e-9 ? { qty: n, unit: l.unit, unitPer: l.unitPer } : { qty: roundQty(base), unit: own, unitPer: 1 };
}

/** Every unit of an item, its own first. A bigger one without a price costs as many times the item's own. */
export function unitChoices(it: { unit: string; salePrice: number | null; purchasePrice: number | null; units: readonly ItemUnit[] }): UnitChoice[] {
  const times = (p: number | null, per: number) => (p == null ? null : exact(p * per));
  return [{ name: it.unit, per: 1, salePrice: it.salePrice, purchasePrice: it.purchasePrice }, ...it.units.map((u) => ({ name: u.name, per: u.per, salePrice: u.salePrice ?? times(it.salePrice, u.per), purchasePrice: u.purchasePrice ?? times(it.purchasePrice, u.per) }))];
}

/** "carton (24 pcs)" for a bigger unit, "pcs" for the item's own. */
export const unitLabel = (u: { name: string; per: number }, own: string): string => (u.per === 1 ? u.name : `${u.name} (${u.per} ${own})`);

/** "10 carton", "400 bag", or just "3" on a line without a unit. */
export const qtyText = (l: { qty: number } & LineUnit): string => (l.unit ? `${l.qty} ${l.unit}` : String(l.qty));

/** The price of a line whose unit changes: the new unit's own, unless the price was typed by hand; that one is kept, per piece. */
export function priceInUnit(typed: string, from: { list: number | null; per: number }, to: { list: number | null; per: number }, dp: Dp): string {
  const n = typed.trim() === "" ? null : Number(typed.replace(/,/g, ""));
  if (n == null || !Number.isFinite(n) || n === 0 || n === from.list) return to.list == null ? (n ? String(roundMoney((n * to.per) / from.per, dp)) : typed) : String(to.list);
  return String(roundMoney((n * to.per) / from.per, dp));
}

/** What is wrong with the units typed on an item, in plain words, or null. */
export function unitsProblem(own: string, ownBarcode: string, units: readonly ItemUnit[]): string | null {
  const names = new Set([own.trim().toLowerCase()]);
  const codes = new Set(ownBarcode ? [ownBarcode.toLowerCase()] : []);
  for (const u of units) {
    const name = u.name.trim().toLowerCase();
    if (!name) return "Give each bigger unit a name, such as carton.";
    if (names.has(name)) return `The unit ${u.name} is there twice.`;
    names.add(name);
    if (!(u.per > 1)) return `Say how many ${own} are in one ${u.name}: more than 1. The item's own unit is its smallest.`;
    if (!u.barcode) continue;
    if (codes.has(u.barcode.toLowerCase())) return `Barcode ${u.barcode} is there twice.`;
    codes.add(u.barcode.toLowerCase());
  }
  return null;
}

/** The unit fields a saved line gets. A line without an item keeps its words only: there is nothing to count it in. */
export const lineUnit = (l: { itemId?: number | null } & LineUnit): { unit: string; unitPer: number } => ({ unit: l.unit ?? "", unitPer: l.itemId ? (l.unitPer ?? 1) : 1 });
