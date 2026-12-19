import "server-only";
import { and, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { comingOrders } from "@/lib/purchase-orders-sql";
import type { FeatureKey } from "@/modules";

/** What still has to be finished before a feature can go off, so no money and no open work is hidden. */
export interface FeatureStop {
  why: string;
  list: { label: string; href: string }[];
  more: number;
}

const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function look(from: PgTable, label: SQL<string>, id: SQL<number>, where: SQL | undefined, href: (id: number) => string, why: (n: number) => string): Promise<FeatureStop | null> {
  const rows = await db.select({ label, id, n: sql<number>`count(*) OVER ()::int` }).from(from).where(where).limit(5);
  return rows.length ? { why: why(rows[0].n), list: rows.map((r) => ({ label: r.label, href: href(r.id) })), more: rows[0].n - rows.length } : null;
}

/** Stock, orders, purchase orders or projects the current company still has under a feature; null when it can go off. */
export async function openWork(key: FeatureKey): Promise<FeatureStop | null> {
  const I = schema.items;
  const O = schema.salesOrders;
  const P = schema.projects;
  const inStock = or(ne(I.onHand, 0), ne(I.stockValue, 0));
  if (key === "stock") return look(I, sql<string>`${I.name}`, sql<number>`${I.id}`, inStock, (id) => `/items/${id}`, (n) => `${s(n, "item still has", "items still have")} stock. Sell it or count it to zero first.`);
  if (key === "serials") return look(I, sql<string>`${I.name}`, sql<number>`${I.id}`, and(eq(I.trackSerials, true), inStock), (id) => `/items/${id}`, (n) => `${s(n, "item with serial numbers still has", "items with serial numbers still have")} stock.`);
  if (key === "orders") return look(O, sql<string>`${O.number}`, sql<number>`${O.id}`, inArray(O.status, ["open", "delivered"]), (id) => `/orders/${id}`, (n) => `${s(n, "order is", "orders are")} not invoiced yet. Invoice or cancel them first.`);
  if (key === "po") return look(schema.purchaseOrders, sql<string>`${schema.purchaseOrders.number}`, sql<number>`${schema.purchaseOrders.id}`, sql`${schema.purchaseOrders.id} IN (${comingOrders})`, (id) => `/purchase-orders/${id}`, (n) => `${s(n, "purchase order is", "purchase orders are")} still waiting for goods. Enter the bill, close or cancel them first.`);
  if (key === "projects") return look(P, sql<string>`coalesce(${P.number}, '#' || ${P.id})`, sql<number>`${P.id}`, inArray(P.status, ["in_progress", "on_hold"]), (id) => `/projects/list/${id}`, (n) => `${s(n, "project is", "projects are")} still running. Complete or cancel them first.`);
  return null;
}
