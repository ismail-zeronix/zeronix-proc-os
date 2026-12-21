import "server-only";
import { and, asc, count, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, seesCosts, type Access } from "@/lib/auth/session";
import { unitChoices, type UnitChoice } from "@/lib/item-units";
import { partNorm } from "@/lib/items";
import { anchorWord, looksSame, numberWords } from "@/lib/items-words";
import type { FeatureKey } from "@/modules";

const I = schema.items;
const C = schema.itemCategories;

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export type ItemRow = Awaited<ReturnType<typeof listItems>>[number];

/** Every item with its category name, A to Z. The page filters and pages them (a company has hundreds, not millions). */
export async function listItems() {
  return db
    .select({
      id: I.id,
      sku: I.sku,
      name: I.name,
      description: I.description,
      categoryId: I.categoryId,
      categoryName: C.name,
      brand: I.brand,
      partNumber: I.partNumber,
      unit: I.unit,
      barcode: I.barcode,
      units: I.units,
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
      isActive: I.isActive,
      notes: I.notes,
      updatedAt: I.updatedAt,
      checkedAt: I.checkedAt,
      aliases: I.aliases,
    })
    .from(I)
    .leftJoin(C, eq(C.id, I.categoryId))
    .orderBy(asc(sql`lower(${I.name})`), asc(I.id));
}

export type CategoryRow = Awaited<ReturnType<typeof listCategories>>[number];

/** Categories in their order, with how many items each has. */
export async function listCategories() {
  return db
    .select({
      id: C.id,
      name: C.name,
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
  purchasePrice: number | null;
  taxCode: string;
  trackStock: boolean;
  trackSerials: boolean;
  onHand: number;
  /** Every unit it is sold and bought in, its own first (lib/item-units.ts). */
  units: UnitChoice[];
  /** The typed text is exactly its code, part number or barcode: a scanner's Enter takes it. */
  exact: boolean;
  /** The unit whose barcode was typed or scanned, when it is a bigger one. */
  scanned: string | null;
  /** Not the same words, but the same number words (lib/items-words.ts): probably this item, typed another way. */
  twin?: boolean;
}

/** Units without the prices this person may not see. */
export const unitsSeen = (units: UnitChoice[], access: Access): UnitChoice[] => withoutPrices(units, { costs: seesCosts(access), prices: can(access, "prices.see") });
const withoutPrices = (units: UnitChoice[], see: { costs: boolean; prices: boolean }): UnitChoice[] => units.map((u) => ({ ...u, salePrice: see.prices ? u.salePrice : null, purchasePrice: see.costs ? u.purchasePrice : null }));

/** The units of these items, for a form that opens with lines already on it. */
export async function unitsOfItems(ids: readonly (number | null | undefined)[], access: Access): Promise<Map<number, UnitChoice[]>> {
  const want = [...new Set(ids.filter((i): i is number => !!i))];
  if (!want.length) return new Map();
  const rows = await db.select({ id: I.id, unit: I.unit, units: I.units, salePrice: I.salePrice, purchasePrice: I.purchasePrice }).from(I).where(inArray(I.id, want));
  return new Map(rows.map((r) => [r.id, unitsSeen(unitChoices(r), access)]));
}

/**
 * Items for a line picker: the SKU, part number, barcode, name or brand typed (an exact code first). Active items only.
 * Purchase prices only with `costs`.
 */
export async function searchItems(q: string, opts: { costs: boolean; /** Selling prices too. */ prices?: boolean; limit?: number; /** Nothing typed: the items sold most lately, then by name. */ usual?: boolean }): Promise<PickedItem[]> {
  const t = q.trim();
  if (!t && !opts.usual) return [];
  const pn = partNorm(t);
  // the barcode of the item itself, or of one of its bigger units
  const code = sql<boolean>`(${I.barcode} = ${t} OR ${I.units} @> ${JSON.stringify([{ barcode: t }])}::jsonb)`;
  const same = sql<boolean>`(lower(${I.sku}) = lower(${t}) OR (${pn} <> '' AND ${I.partNorm} = ${pn}) OR ${code})`;
  const aliases = sql`array_to_string(${I.aliases}, ' ')`;
  const plain = or(ilike(I.sku, like(t)), ilike(I.name, like(t)), ilike(I.brand, like(t)), sql`${aliases} ILIKE ${like(t)}`, code, pn.length >= 3 ? sql`${I.partNorm} LIKE ${`%${pn}%`}` : sql`false`)!;
  // the same product typed another way: found by its longest number word, kept when its number words agree
  const words = numberWords(t);
  const anchor = words.length >= 2 ? anchorWord(words) : null;
  const near = anchor ? sql`(lower(${I.name}) LIKE ${`%${anchor}%`} OR ${I.partNorm} LIKE ${`%${partNorm(anchor)}%`} OR lower(${aliases}) LIKE ${`%${anchor}%`})` : null;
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
      units: I.units,
      aliases: I.aliases,
      exact: same,
      plain: sql<boolean>`${plain}`,
    })
    .from(I)
    .where(!t ? eq(I.isActive, true) : and(eq(I.isActive, true), near ? or(plain, near) : plain))
    .orderBy(t ? sql`CASE WHEN ${same} THEN 0 ELSE 1 END` : sql`(SELECT count(*) FROM (SELECT l.item_id FROM invoice_items l WHERE l.item_id IS NOT NULL ORDER BY l.id DESC LIMIT 300) u WHERE u.item_id = items.id) DESC`, asc(sql`lower(${I.name})`))
    .limit(near ? 40 : (opts.limit ?? 12));
  const see = { costs: opts.costs, prices: opts.prices !== false };
  const marked = rows
    .map(({ aliases: also, plain: hit, ...r }) => ({ ...r, hit, twin: !!near && !r.exact && [r.name, r.partNumber, ...also].some((n) => looksSame(words, numberWords(n))) }))
    .filter((r) => r.hit || r.twin);
  // exact codes first, then the twins ("same item?"), then the rest as found
  const picked = near ? [...marked.filter((r) => r.exact), ...marked.filter((r) => !r.exact && r.twin), ...marked.filter((r) => !r.exact && !r.twin)].slice(0, opts.limit ?? 12) : marked;
  return picked.map(({ hit, ...r }) => (void hit, {
    ...r,
    purchasePrice: see.costs ? r.purchasePrice : null,
    salePrice: see.prices ? r.salePrice : null,
    units: withoutPrices(unitChoices(r), see),
    scanned: t ? (r.units.find((u) => u.barcode === t)?.name ?? null) : null,
  }));
}

/** How many document lines use an item (an item in use can be switched off, never deleted). */
export async function itemUsage(itemId: number): Promise<number> {
  const tables = [schema.dealItems, schema.quoteItems, schema.salesOrderItems, schema.invoiceItems, schema.creditNoteItems, schema.purchaseOrderItems, schema.billItems, schema.debitNoteItems];
  const counts = await Promise.all(tables.map((t) => db.select({ n: count() }).from(t).where(eq(t.itemId, itemId))));
  return counts.reduce((s, [r]) => s + Number(r?.n ?? 0), 0);
}

/** What a typed line usually is here: goods where the company keeps stock, else what most of its items are. */
export async function usualLineKind(features: ReadonlySet<FeatureKey>): Promise<"product" | "service"> {
  if (features.has("stock")) return "product";
  const [r] = await db
    .select({ goods: sql<number>`count(*) filter (where ${schema.items.kind} = 'goods')::int`, services: sql<number>`count(*) filter (where ${schema.items.kind} = 'service')::int` })
    .from(schema.items)
    .where(eq(schema.items.isActive, true));
  return r.services > r.goods ? "service" : "product";
}

export interface TwinItem {
  id: number;
  sku: string;
  name: string;
  partNumber: string;
  unit: string;
  onHand: number;
  trackStock: boolean;
}

/**
 * For each item, the other active items that are probably the same product (their number words agree, lib/items-words.ts),
 * or share its maker's code. Worked out now from the names; nothing is stored.
 */
export async function twinsOf(items: readonly { id: number; name: string; partNumber: string }[]): Promise<Map<number, TwinItem[]>> {
  const out = new Map<number, TwinItem[]>();
  for (const it of items.slice(0, 100)) {
    const words = numberWords(it.name);
    const anchor = words.length >= 2 ? anchorWord(words) : null;
    const pn = partNorm(it.partNumber);
    if (!anchor && pn.length < 3) continue;
    const near = or(
      anchor ? sql`lower(${I.name}) LIKE ${`%${anchor}%`}` : undefined,
      anchor ? sql`lower(array_to_string(${I.aliases}, ' ')) LIKE ${`%${anchor}%`}` : undefined,
      pn.length >= 3 ? eq(I.partNorm, pn) : undefined,
    );
    const rows = await db
      .select({ id: I.id, sku: I.sku, name: I.name, partNumber: I.partNumber, partNorm: I.partNorm, unit: I.unit, onHand: I.onHand, trackStock: I.trackStock, aliases: I.aliases })
      .from(I)
      .where(and(eq(I.isActive, true), sql`${I.id} <> ${it.id}`, near))
      .limit(30);
    const twins = rows
      .filter((r) => (pn.length >= 3 && r.partNorm === pn) || [r.name, ...r.aliases].some((n) => looksSame(words, numberWords(n))))
      .map(({ partNorm: p, aliases: a, ...r }) => (void p, void a, r));
    if (twins.length) out.set(it.id, twins.slice(0, 5));
  }
  return out;
}
