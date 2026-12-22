"use server";

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { salesCodes } from "@/lib/tax/doc-tax";
import { companyBook } from "@/lib/org";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertAccess } from "@/lib/access/guard";
import { seesCosts } from "@/lib/auth/session";
import type { Right } from "@/modules";
import { dubaiToday } from "@/lib/dates";
import { takeNumber } from "@/lib/doc-numbers";
import { unitsProblem, type ItemUnit } from "@/lib/item-units";
import { itemFlags, itemsHave, partNorm, STARTER_CATEGORIES } from "@/lib/items";
import { itemUsage } from "@/lib/items-data";
import { mergeItems } from "@/lib/items-merge";
import { addCategories } from "@/lib/industry-apply";
import { itemHasMoves } from "@/lib/inventory/engine";
import { currentOrgId, setTxOrg } from "@/lib/org";

import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";
import { exact, roundQty } from "@/lib/money";

const I = schema.items;
const C = schema.itemCategories;

/** Who is saving, what the company's items can be (stock, serials), and whether this person may touch prices and costs. */
async function itemAccess(right: Right) {
  const access = await assertAccess(right);
  return { user: access.user, costs: seesCosts(access), prices: access.rights.has("prices.see"), have: itemsHave(access.features), checks: access.rights.has("items.edit"), orgId: await currentOrgId() };
}

function refresh(itemId?: number) {
  revalidatePath("/items");
  revalidatePath("/stock");
  if (itemId) revalidatePath(`/items/${itemId}`);
}

const money = z.number().min(0, "Prices cannot be below zero").max(99_999_999).nullable();
/** A VAT code of the country's sales codes (checked by salesCode in each action). */
const taxCode = z.string().trim().toUpperCase().max(4);

/** Refuses a VAT code the company's country does not use for sales. */
async function salesCode(code: string): Promise<void> {
  if (!salesCodes(await companyBook()).includes(code)) throw new UserError(`${code} is not a VAT code for sales here.`);
}

/** Spaces a scanner or a paste adds are not part of a barcode. */
const barcode = z
  .string()
  .max(80)
  .transform((s) => s.replace(/\s+/g, ""))
  .default("");

const itemSchema = z.object({
  id: z.number().int().positive().optional(),
  sku: z.string().trim().max(40, "Keep the SKU under 40 characters").default(""),
  name: z.string().trim().min(1, "Give the item a name").max(200),
  description: z.string().trim().max(1000).default(""),
  categoryId: z.number().int().positive().nullable().default(null),
  brand: z.string().trim().max(80).default(""),
  partNumber: z.string().trim().max(80).default(""),
  unit: z.string().trim().max(20).default("pcs"),
  /** The code a scanner reads for one of its own unit. */
  barcode,
  /** Bigger units it is sold and bought in. Left out, the ones it has stay. */
  units: z
    .array(z.object({ name: z.string().trim().min(1, "Give each bigger unit a name, such as carton").max(20), per: z.number().positive("Say how many are in each bigger unit").max(1_000_000).transform(roundQty), salePrice: money.default(null), purchasePrice: money.default(null), barcode }))
    .max(8, "Eight bigger units are the most an item can have")
    .optional(),
  kind: z.enum(["goods", "service"]).default("goods"),
  trackStock: z.boolean().default(false),
  trackSerials: z.boolean().default(false),
  salePrice: money.default(null),
  purchasePrice: money.default(null),
  taxCode: taxCode.default("SR"),
  reorderLevel: z.number().min(0).max(9_999_999).nullable().default(null),
  notes: z.string().trim().max(1000).default(""),
  isActive: z.boolean().default(true),
});
export type ItemInput = z.input<typeof itemSchema>;

/** A SKU nobody uses yet, from Settings › Numbers (one typed by hand is passed over). */
const freeSku = (tx: Tx) => takeNumber(tx, "item", dubaiToday());

async function assertSkuFree(tx: Tx, orgId: number, sku: string, id?: number) {
  const [taken] = await tx
    .select({ id: I.id, name: I.name })
    .from(I)
    .where(and(eq(I.organizationId, orgId), sql`lower(${I.sku}) = lower(${sku})`, id ? ne(I.id, id) : sql`true`));
  if (taken) throw new UserError(`SKU ${sku} is already used by "${taken.name}".`);
}

/** A maker's code (part number, model, article no.) stands for one item: the same code typed again finds that item. */
async function assertRefFree(tx: Tx, orgId: number, norm: string, id?: number) {
  if (norm.length < 3) return;
  const [taken] = await tx
    .select({ sku: I.sku, name: I.name, partNumber: I.partNumber })
    .from(I)
    .where(and(eq(I.organizationId, orgId), eq(I.partNorm, norm), eq(I.isActive, true), id ? ne(I.id, id) : sql`true`))
    .limit(1);
  if (taken) throw new UserError(`${taken.partNumber} is already item ${taken.sku}, "${taken.name}". Use that item.`);
}

/** A barcode stands for one item and one unit in the whole company: a scan must never be a guess. */
async function assertBarcodesFree(tx: Tx, orgId: number, codes: string[], id?: number) {
  const want = [...new Set(codes.filter(Boolean))];
  if (!want.length) return;
  // two people saving the same code at once wait for each other
  await tx.execute(sql`SELECT pg_advisory_xact_lock(7021, ${orgId})`);
  for (const code of want) {
    const [taken] = await tx
      .select({ name: I.name, sku: I.sku })
      .from(I)
      .where(and(eq(I.organizationId, orgId), sql`(${I.barcode} = ${code} OR ${I.units} @> ${JSON.stringify([{ barcode: code }])}::jsonb)`, id ? ne(I.id, id) : sql`true`))
      .limit(1);
    if (taken) throw new UserError(`Barcode ${code} is already on "${taken.name}" (${taken.sku}).`);
  }
}

async function assertCategory(tx: Tx, orgId: number, categoryId: number | null) {
  if (!categoryId) return;
  const [c] = await tx.select({ id: C.id }).from(C).where(and(eq(C.id, categoryId), eq(C.organizationId, orgId)));
  if (!c) throw new UserError("That category no longer exists.");
}

/** Adds or changes an item. Blank SKU = the next item number. */
export async function saveItem(input: ItemInput) {
  const me = await itemAccess(input.id ? "items.edit" : "items.make");
  const d = parseInput(itemSchema, input);
  await salesCode(d.taxCode);
  const result = await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    await assertCategory(tx, me.orgId, d.categoryId);
    const [before] = d.id ? await tx.select().from(I).where(and(eq(I.id, d.id), eq(I.organizationId, me.orgId))).for("update") : [];
    if (d.id && !before) throw new UserError("That item no longer exists.");
    const flags = itemFlags(d, me.have, before);
    // stock already moved with these switches: changing them would leave its stock and serials meaning something else
    if (before && (before.kind !== flags.kind || before.trackStock !== flags.trackStock || before.trackSerials !== flags.trackSerials) && (await itemHasMoves(tx, me.orgId, before.id)))
      throw new UserError("This item already has stock moves, so goods/service, Track stock and Serial numbers can no longer change. Make a new item instead.");
    const sku = d.sku || before?.sku || (await freeSku(tx));
    await assertSkuFree(tx, me.orgId, sku, d.id);
    const unit = d.unit || (flags.kind === "service" ? "job" : "pcs");
    // prices and costs somebody does not see stay as they were, unit by unit
    const units: ItemUnit[] = d.units
      ? d.units.map((u) => {
          const was = before?.units.find((x) => x.name === u.name);
          return { name: u.name, per: u.per, barcode: u.barcode, salePrice: me.prices ? (u.salePrice == null ? null : exact(u.salePrice)) : (was?.salePrice ?? null), purchasePrice: me.costs ? (u.purchasePrice == null ? null : exact(u.purchasePrice)) : (was?.purchasePrice ?? null) };
        })
      : (before?.units ?? []);
    const problem = unitsProblem(unit, d.barcode, units);
    if (problem) throw new UserError(problem);
    await assertBarcodesFree(tx, me.orgId, [d.barcode, ...units.map((u) => u.barcode)], d.id);
    if (!before || partNorm(d.partNumber) !== before.partNorm) await assertRefFree(tx, me.orgId, partNorm(d.partNumber), d.id);
    const values = {
      sku,
      name: d.name,
      description: d.description,
      categoryId: d.categoryId,
      brand: d.brand,
      partNumber: d.partNumber,
      partNorm: partNorm(d.partNumber),
      unit,
      barcode: d.barcode,
      units,
      ...flags,
      // prices and costs: someone who does not see them leaves them as they were
      salePrice: me.prices ? (d.salePrice == null ? null : exact(d.salePrice)) : (before?.salePrice ?? null),
      purchasePrice: me.costs ? (d.purchasePrice == null ? null : exact(d.purchasePrice)) : (before?.purchasePrice ?? null),
      taxCode: d.taxCode,
      reorderLevel: flags.trackStock ? d.reorderLevel : null,
      notes: d.notes,
      isActive: d.isActive,
      updatedAt: new Date(),
    };
    if (before) {
      await tx.update(I).set(values).where(eq(I.id, before.id));
      await audit(tx, { userId: me.user.id, orgId: me.orgId, action: "item.update", entity: "item", entityId: before.id, summary: `Item ${sku} ${d.name} changed`, before: { sku: before.sku, name: before.name, salePrice: before.salePrice, trackStock: before.trackStock }, after: { sku, name: d.name, salePrice: values.salePrice, trackStock: values.trackStock } });
      return { id: before.id, sku };
    }
    // made by someone who does not look after the items (a salesperson on a document): new, to check for a twin
    const [row] = await tx.insert(I).values({ ...values, organizationId: me.orgId, createdBy: me.user.id, checkedAt: me.checks ? new Date() : null, checkedBy: me.checks ? me.user.id : null }).returning({ id: I.id });
    await audit(tx, { userId: me.user.id, orgId: me.orgId, action: "item.create", entity: "item", entityId: row.id, summary: `Item ${sku} ${d.name} added`, after: { sku, name: d.name, kind: values.kind, trackStock: values.trackStock } });
    return { id: row.id, sku };
  });
  refresh(result.id);
  return result;
}

/** A new item made on a document, looked at: it is not a twin of another, so it is no longer "to check". */
export async function checkItem(itemId: number) {
  const me = await itemAccess("items.edit");
  await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    const [it] = await tx.update(I).set({ checkedAt: new Date(), checkedBy: me.user.id }).where(and(eq(I.id, itemId), eq(I.organizationId, me.orgId))).returning({ sku: I.sku, name: I.name });
    if (!it) throw new UserError("That item no longer exists.");
    await audit(tx, { userId: me.user.id, orgId: me.orgId, action: "item.check", entity: "item", entityId: itemId, summary: `Item ${it.sku} ${it.name} checked: not a twin` });
  });
  refresh(itemId);
}

/** Two items that are one product made one: everything of `goneId` moves to `keepId` (lib/items-merge.ts). */
export async function mergeItem(keepId: number, goneId: number) {
  const me = await itemAccess("items.edit");
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    return mergeItems(tx, me.orgId, keepId, goneId, me.user.id);
  });
  refresh(keepId);
  revalidatePath(`/items/${goneId}`);
  return r;
}

/** Switches an item off (it stays on old documents, it is no longer offered on new lines) or back on. */
export async function setItemActive(itemId: number, active: boolean) {
  const me = await itemAccess("items.edit");
  await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    const [it] = await tx.update(I).set({ isActive: active, updatedAt: new Date() }).where(and(eq(I.id, itemId), eq(I.organizationId, me.orgId))).returning({ sku: I.sku, name: I.name });
    if (!it) throw new UserError("That item no longer exists.");
    await audit(tx, { userId: me.user.id, orgId: me.orgId, action: active ? "item.activate" : "item.deactivate", entity: "item", entityId: itemId, summary: `Item ${it.sku} ${active ? "switched back on" : "switched off"}` });
  });
  refresh(itemId);
}

/** Switches several items off or back on at once (the list's bulk bar). */
export async function setItemsActive(itemIds: number[], active: boolean) {
  const me = await itemAccess("items.edit");
  const ids = [...new Set(itemIds)].filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) throw new UserError("Pick the items first.");
  if (ids.length > 500) throw new UserError("Pick at most 500 items at a time.");
  const done = await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    const rows = await tx
      .update(I)
      .set({ isActive: active, updatedAt: new Date() })
      .where(and(inArray(I.id, ids), eq(I.organizationId, me.orgId), ne(I.isActive, active)))
      .returning({ id: I.id, sku: I.sku });
    for (const it of rows)
      await audit(tx, { userId: me.user.id, orgId: me.orgId, action: active ? "item.activate" : "item.deactivate", entity: "item", entityId: it.id, summary: `Item ${it.sku} ${active ? "switched back on" : "switched off"}` });
    return rows.length;
  });
  refresh();
  return { done };
}

/** Deletes an item that no document uses; one in use can only be switched off. */
export async function deleteItem(itemId: number) {
  const me = await itemAccess("items.cancel");
  const used = await itemUsage(itemId);
  if (used) throw new UserError(`This item is on ${used} document line${used === 1 ? "" : "s"}. Switch it off instead: it then stays on those documents.`);
  await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    const [it] = await tx.delete(I).where(and(eq(I.id, itemId), eq(I.organizationId, me.orgId))).returning({ sku: I.sku, name: I.name });
    if (!it) throw new UserError("That item no longer exists.");
    await audit(tx, { userId: me.user.id, orgId: me.orgId, action: "item.delete", entity: "item", entityId: itemId, summary: `Item ${it.sku} ${it.name} deleted` });
  });
  refresh();
}

/* ---------- categories ---------- */

const categorySchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1, "Give the category a name").max(80),
  kind: z.enum(["goods", "service"]).default("goods"),
  unit: z.string().trim().max(20).default(""),
  taxCode: taxCode.default("SR"),
  trackStock: z.boolean().default(false),
  trackSerials: z.boolean().default(false),
});
export type CategoryInput = z.input<typeof categorySchema>;

export async function saveCategory(input: CategoryInput) {
  const me = await itemAccess(input.id ? "items.edit" : "items.make");
  const d = parseInput(categorySchema, input);
  await salesCode(d.taxCode);
  const id = await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    const [taken] = await tx
      .select({ id: C.id })
      .from(C)
      .where(and(eq(C.organizationId, me.orgId), sql`lower(${C.name}) = lower(${d.name})`, d.id ? ne(C.id, d.id) : sql`true`));
    if (taken) throw new UserError(`There is already a category called ${d.name}.`);
    const [before] = d.id ? await tx.select().from(C).where(and(eq(C.id, d.id), eq(C.organizationId, me.orgId))) : [];
    const values = { name: d.name, unit: d.unit, taxCode: d.taxCode, ...itemFlags(d, me.have, before) };
    if (d.id) {
      const [c] = await tx.update(C).set(values).where(and(eq(C.id, d.id), eq(C.organizationId, me.orgId))).returning({ id: C.id });
      if (!c) throw new UserError("That category no longer exists.");
      return c.id;
    }
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${C.sort}), 0)::int` }).from(C).where(eq(C.organizationId, me.orgId));
    const [c] = await tx.insert(C).values({ ...values, organizationId: me.orgId, sort: n + 1 }).returning({ id: C.id });
    await audit(tx, { userId: me.user.id, orgId: me.orgId, action: "item_category.create", entity: "item_category", entityId: c.id, summary: `Item category ${d.name} added` });
    return c.id;
  });
  refresh();
  return { id };
}

/** Deletes a category; its items stay, without a category. */
export async function deleteCategory(categoryId: number) {
  const me = await itemAccess("items.cancel");
  await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    const [c] = await tx.delete(C).where(and(eq(C.id, categoryId), eq(C.organizationId, me.orgId))).returning({ name: C.name });
    if (!c) throw new UserError("That category no longer exists.");
    await audit(tx, { userId: me.user.id, orgId: me.orgId, action: "item_category.delete", entity: "item_category", entityId: categoryId, summary: `Item category ${c.name} deleted` });
  });
  refresh();
}

/** The starter set: goods for a company that keeps stock, else services. Names that already exist are skipped. */
export async function addStarterCategories() {
  const me = await itemAccess("items.make");
  const set = STARTER_CATEGORIES[me.have.stock ? "goods" : "services"];
  const added = await db.transaction(async (tx) => {
    await setTxOrg(tx, me.orgId);
    return addCategories(tx, me.orgId, set, me.have);
  });
  refresh();
  return { added };
}
