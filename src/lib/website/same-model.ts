/**
 * One model sold under several part numbers (another colour, keyboard or region kit) shows up as products with the same
 * name in the same category. Their pages are near copies, so one of them, the oldest (lowest id), is the canonical
 * page: the others point their canonical there and stay out of the sitemap, and the canonical page lists every part
 * number so a search for any of them still lands on it. Pure, no database.
 */

export const modelKey = (categoryId: number | null | undefined, name: string): string => `${categoryId ?? 0}|${name.trim().toLowerCase().replace(/\s+/g, " ")}`;

/** id → the id of its model's canonical page (itself when it is the canonical one or has no twin). */
export function modelLeads(rows: { id: number; categoryId: number | null; name: string }[]): Map<number, number> {
  const lead = new Map<string, number>();
  for (const r of rows) {
    const k = modelKey(r.categoryId, r.name);
    const cur = lead.get(k);
    if (cur === undefined || r.id < cur) lead.set(k, r.id);
  }
  return new Map(rows.map((r) => [r.id, lead.get(modelKey(r.categoryId, r.name))!]));
}

/** What sets a twin apart from this product, from the spec values that differ ("Luna Gray"). */
export function twinNote(mine: Record<string, string>, theirs: Record<string, string>): string {
  return Object.keys(theirs)
    .filter((k) => theirs[k] && theirs[k] !== mine[k])
    .map((k) => theirs[k])
    .slice(0, 2)
    .join(", ");
}

/**
 * "More in this category": the same brand first, then the nearest price, then by name, so pages in one category do not
 * all list the same ten products (crawlers flagged them as copies of each other).
 */
export function rankRelated<T extends { brandSlug: string | null; listPrice: string | number | null; name: string | null }>(rows: T[], me: { brandSlug: string | null; listPrice: string | number | null }, limit = 10): T[] {
  const price = Number(me.listPrice) || 0;
  const gap = (r: T) => (price && Number(r.listPrice) ? Math.abs(Number(r.listPrice) - price) : Number.MAX_SAFE_INTEGER);
  const brand = (r: T) => (me.brandSlug && r.brandSlug === me.brandSlug ? 0 : 1);
  return [...rows].sort((a, b) => brand(a) - brand(b) || gap(a) - gap(b) || (a.name ?? "").localeCompare(b.name ?? "")).slice(0, limit);
}
