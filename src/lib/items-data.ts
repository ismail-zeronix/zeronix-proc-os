import "server-only";
import { and, asc, count, eq, gt, ilike, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { partNorm } from "@/lib/items";

const I = schema.items;
const C = schema.itemCategories;
const P = alias(schema.itemCategories, "parent_category");
const B = schema.itemBrands;

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export type ItemRow = Awaited<ReturnType<typeof listItems>>[number];

/** Every item with its category name (and the parent category, for "Laptops › Business laptops"), A to Z. The page filters and pages them (a company has hundreds, not millions). */
export async function listItems() {
  return db
    .select({
      id: I.id,
      sku: I.sku,
      name: I.name,
      description: I.description,
      categoryId: I.categoryId,
      categoryName: C.name,
      categoryParentId: C.parentId,
      categoryParentName: P.name,
      brand: I.brand,
      partNumber: I.partNumber,
      unit: I.unit,
      kind: I.kind,
      trackStock: I.trackStock,
      trackSerials: I.trackSerials,
      salePrice: I.salePrice,
      purchasePrice: I.purchasePrice,
      taxCode: I.taxCode,
      reorderLevel: I.reorderLevel,
      onHand: I.onHand,
      stockValue: I.stockValue,
      avgCost: I.avgCost,
      productId: I.productId,
      isActive: I.isActive,
      oneOff: I.oneOff,
      notes: I.notes,
      updatedAt: I.updatedAt,
    })
    .from(I)
    .leftJoin(C, eq(C.id, I.categoryId))
    .leftJoin(P, eq(P.id, C.parentId))
    .orderBy(asc(sql`lower(${I.name})`), asc(I.id));
}

export type CategoryRow = Awaited<ReturnType<typeof listCategories>>[number];

/**
 * Categories as a tree in display order: each top category followed by its sub-categories, with how many items each has
 * (a top category counts only the items filed directly under it).
 */
export async function listCategories() {
  const rows = await db
    .select({
      id: C.id,
      name: C.name,
      parentId: C.parentId,
      sort: C.sort,
      kind: C.kind,
      unit: C.unit,
      taxCode: C.taxCode,
      trackStock: C.trackStock,
      trackSerials: C.trackSerials,
      isActive: C.isActive,
      items: sql<number>`(SELECT count(*)::int FROM ${I} WHERE ${I.categoryId} = ${C.id})`,
    })
    .from(C)
    .orderBy(asc(C.sort), asc(sql`lower(${C.name})`));
  const tops = rows.filter((r) => !r.parentId);
  const out: (typeof rows[number] & { parentName: string | null })[] = [];
  for (const t of tops) {
    out.push({ ...t, parentName: null });
    for (const c of rows) if (c.parentId === t.id) out.push({ ...c, parentName: t.name });
  }
  return out;
}

export type BrandRow = Awaited<ReturnType<typeof listBrands>>[number];

/** The brand list A to Z, with how many items carry each name. */
export async function listBrands() {
  return db
    .select({
      id: B.id,
      name: B.name,
      isActive: B.isActive,
      items: sql<number>`(SELECT count(*)::int FROM ${I} WHERE lower(${I.brand}) = lower(${B.name}))`,
    })
    .from(B)
    .orderBy(asc(sql`lower(${B.name})`));
}

/** What the line pickers get for one item. Costs only go to people who may see them (`costs`). */
export interface PickedItem {
  id: number;
  sku: string;
  name: string;
  description: string;
  unit: string;
  kind: "goods" | "service";
  brand: string;
  partNumber: string;
  salePrice: number | null;
  /** The last purchase price (finance only). */
  purchasePrice: number | null;
  taxCode: string;
  trackStock: boolean;
  trackSerials: boolean;
  onHand: number;
  /** Weighted average cost of what is in stock (finance only; 0 when nothing was bought yet). */
  avgCost?: number | null;
  reorderLevel?: number | null;
  categoryName?: string | null;
}

/**
 * Items for a line picker: the SKU, part number, name, brand or category typed (an exact SKU or part number first).
 * With nothing typed, the first items A to Z, so the list can be browsed. Active items only. Costs only with `costs`.
 */
export async function searchItems(q: string, opts: { costs: boolean; limit?: number }): Promise<PickedItem[]> {
  const t = q.trim();
  const pn = partNorm(t);
  const rows = await db
    .select({
      id: I.id,
      sku: I.sku,
      name: I.name,
      description: I.description,
      unit: I.unit,
      kind: I.kind,
      brand: I.brand,
      partNumber: I.partNumber,
      salePrice: I.salePrice,
      purchasePrice: I.purchasePrice,
      taxCode: I.taxCode,
      trackStock: I.trackStock,
      trackSerials: I.trackSerials,
      onHand: I.onHand,
      avgCost: I.avgCost,
      reorderLevel: I.reorderLevel,
      categoryName: C.name,
    })
    .from(I)
    .leftJoin(C, eq(C.id, I.categoryId))
    .where(
      and(
        eq(I.isActive, true),
        // a product typed by hand is offered only while it is in stock
        or(eq(I.oneOff, false), gt(I.onHand, 0)),
        t ? or(ilike(I.sku, like(t)), ilike(I.name, like(t)), ilike(I.brand, like(t)), ilike(C.name, like(t)), pn.length >= 3 ? sql`${I.partNorm} LIKE ${`%${pn}%`}` : sql`false`) : undefined,
      ),
    )
    .orderBy(sql`CASE WHEN lower(${I.sku}) = lower(${t}) OR (${pn} <> '' AND ${I.partNorm} = ${pn}) THEN 0 ELSE 1 END`, asc(sql`lower(${I.name})`))
    .limit(opts.limit ?? 40);
  return rows.map((r) => ({ ...r, purchasePrice: opts.costs ? r.purchasePrice : null, avgCost: opts.costs ? r.avgCost : null }));
}

/** How many document lines use an item (an item in use can be switched off, never deleted). */
export async function itemUsage(itemId: number): Promise<number> {
  const tables = [schema.dealItems, schema.quoteItems, schema.salesOrderItems, schema.invoiceItems, schema.creditNoteItems, schema.billItems, schema.debitNoteItems];
  const counts = await Promise.all(tables.map((t) => db.select({ n: count() }).from(t).where(eq(t.itemId, itemId))));
  return counts.reduce((s, [r]) => s + Number(r?.n ?? 0), 0);
}

/** The company's business type (organizations.business_type), read for forms and actions. */
export async function businessTypeOf(orgId: number) {
  const [o] = await db.select({ t: schema.organizations.businessType }).from(schema.organizations).where(eq(schema.organizations.id, orgId));
  return o?.t ?? null;
}
