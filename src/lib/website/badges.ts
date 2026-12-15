import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import type { SiteProductBadge } from "@/db/site-schema";
import type { BadgeColor } from "./contract";

/**
 * Product badges ("Hot", "Deal", "New"…): one list kept in Website › Settings › Badges, up to 2 per product, each with
 * an optional last day. The "% OFF" badge is not here: the site works it out from a running sale.
 */

const B = siteSchema.siteBadges;
const P = siteSchema.siteProducts;

/** How many badges one product carries (the "% OFF" one comes on top). */
export const BADGES_PER_PRODUCT = 2;

export interface BadgeRow {
  id: number;
  label: string;
  color: BadgeColor;
  sort: number;
  /** Products showing it now. */
  products: number;
}

export async function listBadges(): Promise<BadgeRow[]> {
  const rows = await siteDb
    .select({
      id: B.id,
      label: B.label,
      color: B.color,
      sort: B.sort,
      products: sql<number>`(select count(*)::int from site_products p, jsonb_to_recordset(p.badges) as x(id int, until timestamptz) where x.id = site_badges.id and (x.until is null or x.until > now()))`,
    })
    .from(B)
    .orderBy(asc(B.sort), asc(B.id));
  return rows.map((r) => ({ ...r, color: r.color as BadgeColor }));
}

export async function saveBadge(input: { id?: number; label: string; color: BadgeColor; sort: number }): Promise<number> {
  const values = { label: input.label, color: input.color, sort: input.sort };
  if (input.id) {
    const [r] = await siteDb.update(B).set(values).where(eq(B.id, input.id)).returning({ id: B.id });
    return r?.id ?? 0;
  }
  const [r] = await siteDb.insert(B).values(values).returning({ id: B.id });
  return r.id;
}

/** Deletes the badge and takes it off every product. */
export async function deleteBadge(id: number): Promise<void> {
  await siteDb.transaction(async (tx) => {
    await tx
      .update(P)
      .set({ badges: sql`coalesce((select jsonb_agg(e) from jsonb_array_elements(${P.badges}) e where (e->>'id')::int <> ${id}), '[]'::jsonb)` })
      .where(sql`${P.badges} @> ${JSON.stringify([{ id }])}::jsonb`);
    await tx.delete(B).where(eq(B.id, id));
  });
}

/** Keeps known badges only, one of each, at most two. */
export async function cleanProductBadges(list: SiteProductBadge[]): Promise<SiteProductBadge[]> {
  if (!list.length) return [];
  const known = new Set((await siteDb.select({ id: B.id }).from(B).where(inArray(B.id, list.map((b) => b.id)))).map((r) => r.id));
  const seen = new Set<number>();
  return list.filter((b) => known.has(b.id) && !seen.has(b.id) && seen.add(b.id)).slice(0, BADGES_PER_PRODUCT);
}

/**
 * Bulk from the Products list: put one badge on (replacing its old last day) or take it off. A product that already
 * carries two other badges is skipped, not changed behind the team's back.
 */
export async function bulkBadge(ids: number[], badgeId: number, until: string | null, remove: boolean): Promise<{ changed: number; full: number }> {
  if (!ids.length) return { changed: 0, full: 0 };
  const without = sql`coalesce((select jsonb_agg(e) from jsonb_array_elements(${P.badges}) e where (e->>'id')::int <> ${badgeId}), '[]'::jsonb)`;
  if (remove) {
    const rows = await siteDb
      .update(P)
      .set({ badges: without, updatedAt: new Date() })
      .where(sql`${inArray(P.id, ids)} and ${P.badges} @> ${JSON.stringify([{ id: badgeId }])}::jsonb`)
      .returning({ id: P.id });
    return { changed: rows.length, full: 0 };
  }
  const item = JSON.stringify([{ id: badgeId, until }]);
  const rows = await siteDb
    .update(P)
    .set({ badges: sql`${without} || ${item}::jsonb`, updatedAt: new Date() })
    .where(sql`${inArray(P.id, ids)} and jsonb_array_length(${without}) < ${BADGES_PER_PRODUCT}`)
    .returning({ id: P.id });
  return { changed: rows.length, full: ids.length - rows.length };
}
