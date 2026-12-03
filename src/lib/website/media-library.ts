import "server-only";
import { and, desc, eq, ilike, inArray, like, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { siteDb, siteDbConfigured, siteSchema } from "@/db/site";
import { siteFiles } from "./media";

/**
 * Admin › Media library: every picture uploaded for the public site (site_media), where each one is used, and the
 * description (alt text) search engines read. Uploads come in already made smaller by the browser (lib/image-compress.ts).
 */

const M = siteSchema.siteMedia;

export type MediaView = "all" | "unused";

export interface MediaUse {
  kind: "post" | "product" | "category" | "industry" | "brand" | "author";
  id: number;
  label: string;
  href: string | null;
}

export interface MediaRow {
  id: number;
  name: string;
  mime: string;
  size: number;
  alt: string;
  source: string;
  createdAt: Date;
  uploader: string | null;
  uses: MediaUse[];
}

/** True when any page of the site shows picture `id` (a SQL condition on site_media.id). */
const usedSql = (id: SQL | typeof M.id) => sql`(
  exists (select 1 from site_posts p where (p.cover->>'fileId')::int = ${id} or p.body ~ ('/media/' || ${id} || '([^0-9]|$)'))
  or exists (select 1 from site_products p, jsonb_array_elements(p.images) e where (e->>'fileId')::int = ${id})
  or exists (select 1 from site_categories c where (c.image->>'fileId')::int = ${id})
  or exists (select 1 from site_industries i where (i.image->>'fileId')::int = ${id})
  or exists (select 1 from site_brands b where b.logo_file_id = ${id})
  or exists (select 1 from site_authors a where (a.photo->>'fileId')::int = ${id})
)`;

const POST_HREF = (id: number) => `/website/content/${id}`;

/** Where each picture in `ids` is used, newest-first lists per picture. */
export async function mediaUses(ids: number[]): Promise<Map<number, MediaUse[]>> {
  const out = new Map<number, MediaUse[]>();
  if (!ids.length) return out;
  const arr = `{${ids.join(",")}}`;
  const res = await siteDb.execute<{ mid: number; kind: MediaUse["kind"]; ref: number; label: string }>(sql`
    select m.id as mid, 'post' as kind, p.id as ref, p.title as label
      from site_posts p join unnest(${arr}::int[]) m(id) on (p.cover->>'fileId')::int = m.id or p.body ~ ('/media/' || m.id || '([^0-9]|$)')
    union all select (e->>'fileId')::int, 'product', p.id, p.name from site_products p, jsonb_array_elements(p.images) e where (e->>'fileId')::int = any(${arr}::int[])
    union all select (c.image->>'fileId')::int, 'category', c.id, c.name from site_categories c where (c.image->>'fileId')::int = any(${arr}::int[])
    union all select (i.image->>'fileId')::int, 'industry', i.id, i.name from site_industries i where (i.image->>'fileId')::int = any(${arr}::int[])
    union all select b.logo_file_id, 'brand', b.id, b.name from site_brands b where b.logo_file_id = any(${arr}::int[])
    union all select (a.photo->>'fileId')::int, 'author', a.id, a.name from site_authors a where (a.photo->>'fileId')::int = any(${arr}::int[])
  `);
  const href: Record<MediaUse["kind"], ((id: number) => string) | null> = {
    post: POST_HREF,
    product: (id) => `/website/products/${id}`,
    category: (id) => `/website/categories/${id}`,
    industry: (id) => `/website/industries/${id}`,
    brand: (id) => `/website/brands/${id}`,
    author: null,
  };
  for (const r of res.rows) {
    const list = out.get(Number(r.mid)) ?? [];
    if (!list.some((u) => u.kind === r.kind && u.id === Number(r.ref))) list.push({ kind: r.kind, id: Number(r.ref), label: r.label, href: href[r.kind]?.(Number(r.ref)) ?? null });
    out.set(Number(r.mid), list);
  }
  return out;
}

/** One page of pictures, newest first, with who uploaded each one and where it is used. */
export async function listMedia(opts: { q?: string; view?: MediaView; page?: number; pageSize?: number }): Promise<{ rows: MediaRow[]; total: number }> {
  const pageSize = opts.pageSize ?? 60;
  const page = Math.max(1, opts.page ?? 1);
  const conds: SQL[] = [like(M.mime, "image/%")];
  const q = opts.q?.trim();
  if (q) conds.push(/^\d+$/.test(q) ? or(eq(M.id, Number(q)), ilike(M.name, `%${q}%`))! : or(ilike(M.name, `%${q}%`), ilike(M.alt, `%${q}%`), ilike(M.source, `%${q}%`))!);
  if (opts.view === "unused") conds.push(sql`not ${usedSql(M.id)}`);
  const where = and(...conds);
  const [{ total }] = await siteDb.select({ total: sql<number>`count(*)::int` }).from(M).where(where);
  const rows = await siteDb
    .select()
    .from(M)
    .where(where)
    .orderBy(desc(M.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const uses = await mediaUses(rows.map((r) => r.id));
  const userIds = [...new Set(rows.map((r) => r.uploadedBy).filter((x): x is number => x != null))];
  const users = userIds.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, userIds)) : [];
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  return {
    total,
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name,
      mime: r.mime,
      size: r.size,
      alt: r.alt,
      source: r.source,
      createdAt: r.createdAt,
      uploader: r.uploadedBy != null ? (nameOf.get(r.uploadedBy) ?? null) : null,
      uses: uses.get(r.id) ?? [],
    })),
  };
}

/** Totals for the toolbar: pictures, bytes on disk, and how many no page uses. */
export async function mediaTotals(): Promise<{ count: number; bytes: number; unused: number }> {
  const [r] = await siteDb
    .select({ count: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${M.size}), 0)::bigint`, unused: sql<number>`count(*) filter (where not ${usedSql(M.id)})::int` })
    .from(M)
    .where(like(M.mime, "image/%"));
  return { count: r.count, bytes: Number(r.bytes), unused: r.unused };
}

export async function updateMedia(id: number, patch: { alt: string; source: string }): Promise<void> {
  await siteDb.update(M).set({ alt: patch.alt.slice(0, 300), source: patch.source.slice(0, 200) }).where(eq(M.id, id));
}

/**
 * Removes pictures no page uses: the row and the file. A picture still in use is kept and named in the error, so a
 * post or product never loses its picture by accident.
 */
export async function deleteUnusedMedia(ids: number[]): Promise<number> {
  if (!ids.length) return 0;
  const uses = await mediaUses(ids);
  const busy = ids.filter((id) => uses.get(id)?.length);
  if (busy.length) throw new Error(busy.length === 1 ? `Picture ${busy[0]} is still used on the site; remove it there first` : `${busy.length} of these pictures are still used on the site; remove them there first`);
  const rows = await siteDb.delete(M).where(and(inArray(M.id, ids), like(M.mime, "image/%"))).returning({ storedName: M.storedName });
  for (const r of rows) await siteFiles.remove(r.storedName);
  return rows.length;
}

/** False on a server without the website database (SITE_DATABASE_URL unset): the library page says so. */
export const mediaLibraryReady = siteDbConfigured;
