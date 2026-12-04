import "server-only";
import { eq, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { ICT_BRANDS, ictTree } from "@/lib/ict-catalog";
import { itemFlags } from "@/lib/items";
import { setTxOrg } from "@/lib/org";
import type { Tx } from "@/lib/tx";

const C = schema.itemCategories;
const B = schema.itemBrands;

/**
 * Adds the ICT category tree (lib/ict-catalog.ts): each top category and its sub-categories that the company does not
 * have yet, by name. A category already there keeps its own settings. Running it twice adds nothing.
 */
export async function addIctCategoriesTx(tx: Tx, orgId: number, business: Parameters<typeof itemFlags>[1], userId: number | null): Promise<number> {
  await setTxOrg(tx, orgId);
  const have = await tx.select({ id: C.id, name: C.name, parentId: C.parentId }).from(C).where(eq(C.organizationId, orgId));
  const key = (parentId: number | null, name: string) => `${parentId ?? 0}|${name.toLowerCase()}`;
  const known = new Map(have.map((c) => [key(c.parentId, c.name), c.id]));
  let [{ sort }] = await tx.select({ sort: sql<number>`coalesce(max(${C.sort}), 0)::int` }).from(C).where(eq(C.organizationId, orgId));
  let added = 0;
  const put = async (c: { name: string; kind: "goods" | "service"; unit?: string; trackStock?: boolean; trackSerials?: boolean }, parentId: number | null) => {
    const found = known.get(key(parentId, c.name));
    if (found) return found;
    const flags = itemFlags({ kind: c.kind, trackStock: !!c.trackStock, trackSerials: !!c.trackSerials }, business);
    const [row] = await tx.insert(C).values({ organizationId: orgId, name: c.name, parentId, unit: c.unit ?? "", sort: ++sort, ...flags }).returning({ id: C.id });
    known.set(key(parentId, c.name), row.id);
    added++;
    return row.id;
  };
  for (const t of ictTree()) {
    const pid = await put(t.parent, null);
    for (const sub of t.subs) await put(sub, pid);
  }
  if (added) await audit(tx, { userId, orgId, action: "item_category.ict", entity: "item_category", summary: `ICT categories added: ${added}` });
  return added;
}

/** Adds the ICT brands (lib/ict-catalog.ts) the list does not have yet. */
export async function addIctBrandsTx(tx: Tx, orgId: number, userId: number | null): Promise<number> {
  await setTxOrg(tx, orgId);
  const have = new Set((await tx.select({ name: B.name }).from(B).where(eq(B.organizationId, orgId))).map((b) => b.name.toLowerCase()));
  const fresh = ICT_BRANDS.filter((b) => !have.has(b.toLowerCase()));
  if (fresh.length) {
    await tx.insert(B).values(fresh.map((name) => ({ organizationId: orgId, name })));
    await audit(tx, { userId, orgId, action: "item_brand.ict", entity: "item_brand", summary: `ICT brands added: ${fresh.length}` });
  }
  return fresh.length;
}
