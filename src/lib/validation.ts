/**
 * Shared input rules for server actions (pure, no database). One place for what a day, an amount and a quantity are, so
 * every form checks them the same way.
 */
import { z } from "zod";
import { exact, roundQty } from "@/lib/money";

/** True for a real calendar day written YYYY-MM-DD: "2026-02-31" and "2026-13-01" are not. */
export function isDay(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A YYYY-MM-DD day that exists in the calendar. */
export const dayString = (message = "Pick a valid date") => z.string().refine(isDay, message);

/**
 * An amount or a price as typed, kept to three decimals: what the database keeps, and enough for every currency. Totals
 * are then rounded to the company's own decimals, and a payment with more decimals than its currency is refused.
 */
export const toAmount = (n: number) => exact(n);

/** A quantity on an invoice, bill or note: numeric(…,3) in the database, so it is kept to three decimals here too. */
export const toQty = (n: number) => roundQty(n);

/** The unit of a document line, and how many of the item's own unit are in it (lib/item-units.ts). */
export const unitFields = {
  unit: z.string().trim().max(20).default(""),
  unitPer: z.number().positive("Pick the unit again").max(1_000_000).transform(toQty).default(1),
};
