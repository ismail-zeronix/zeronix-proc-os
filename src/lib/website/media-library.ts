import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, like, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { siteDb, siteDbConfigured, siteSchema } from "@/db/site";
import { siteFiles } from "./media";

/**
 * Admin › Media library: every picture uploaded for the public site (site_media), where each one is used, and the
 * description (alt text) search engines read. Uploads come in already made smaller by the browser (lib/image-compress.ts).
 */

const M = siteSchema.siteMedia;
const F = siteSchema.siteMediaFolders;

export type MediaView = "all" | "unused";

export interface MediaUse {
  kind: "post" | "product" | "category" | "industry" | "brand" | "author" | "campaign";
  id: number;
  label: string;
  href: string | null;
}

export interface MediaRow {
  id: number;
  folderId: number | null;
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
  or exists (select 1 from site_campaigns c where c.draft::text ~ ('"fileId": ?' || ${id} || '[,}]') or coalesce(c.content::text, '') ~ ('"fileId": ?' || ${id} || '[,}]'))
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
    union all select m.id, 'campaign', c.id, c.name from site_campaigns c join unnest(${arr}::int[]) m(id) on c.draft::text ~ ('"fileId": ?' || m.id || '[,}]') or coalesce(c.content::text, '') ~ ('"fileId": ?' || m.id || '[,}]')
  `);
  const href: Record<MediaUse["kind"], ((id: number) => string) | null> = {
    post: POST_HREF,
    product: (id) => `/website/products/${id}`,
    category: (id) => `/website/categories/${id}`,
    industry: (id) => `/website/industries/${id}`,
    brand: (id) => `/website/brands/${id}`,
    campaign: (id) => `/website/campaigns/${id}`,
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
/**
 * `folder`: the pictures filed in that folder (null = the top of the library); left out = every folder. A search looks
 * in every folder.
 */
export async function listMedia(opts: { q?: string; view?: MediaView; page?: number; pageSize?: number; folder?: number | null }): Promise<{ rows: MediaRow[]; total: number }> {
  const pageSize = opts.pageSize ?? 60;
  const page = Math.max(1, opts.page ?? 1);
  const conds: SQL[] = [like(M.mime, "image/%")];
  const q = opts.q?.trim();
  if (q) conds.push(/^\d+$/.test(q) ? or(eq(M.id, Number(q)), ilike(M.name, `%${q}%`))! : or(ilike(M.name, `%${q}%`), ilike(M.alt, `%${q}%`), ilike(M.source, `%${q}%`))!);
  if (opts.view === "unused") conds.push(sql`not ${usedSql(M.id)}`);
  if (opts.folder !== undefined && !q) conds.push(opts.folder === null ? isNull(M.folderId) : eq(M.folderId, opts.folder));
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
      folderId: r.folderId,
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

// ---------- folders ----------

export interface MediaFolder {
  id: number;
  name: string;
  parentId: number | null;
  /** Pictures filed directly in it, and folders directly in it. */
  pictures: number;
  folders: number;
}

const folderName = (name: string) => {
  const n = name.replace(/\s+/g, " ").trim().slice(0, 60);
  if (!n) throw new Error("Give the folder a name");
  if (/[\/\\]/.test(n)) throw new Error("A folder name cannot have / or \\ in it");
  return n;
};

/** The folders directly in `parentId` (null = the top of the library), by name, with what each one holds. */
export async function listFolders(parentId: number | null): Promise<MediaFolder[]> {
  const rows = await siteDb
    .select({
      id: F.id,
      name: F.name,
      parentId: F.parentId,
      pictures: sql<number>`(select count(*)::int from site_media m where m.folder_id = "site_media_folders"."id")`,
      folders: sql<number>`(select count(*)::int from site_media_folders c where c.parent_id = "site_media_folders"."id")`,
    })
    .from(F)
    .where(parentId === null ? isNull(F.parentId) : eq(F.parentId, parentId))
    .orderBy(asc(F.name));
  return rows;
}

/** Every folder with its full path ("Campaigns › Christmas & New Year"), for "Move to". */
export async function allFolders(): Promise<{ id: number; path: string }[]> {
  const rows = await siteDb.select({ id: F.id, name: F.name, parentId: F.parentId }).from(F);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const path = (id: number, seen = new Set<number>()): string => {
    const r = byId.get(id);
    if (!r || seen.has(id)) return "";
    seen.add(id);
    return r.parentId ? `${path(r.parentId, seen)} › ${r.name}` : r.name;
  };
  return rows.map((r) => ({ id: r.id, path: path(r.id) })).sort((a, b) => a.path.localeCompare(b.path));
}

/** The folder and the ones above it, top first (the breadcrumb); [] for the top of the library or an unknown id. */
export async function folderTrail(id: number | null): Promise<{ id: number; name: string }[]> {
  const trail: { id: number; name: string }[] = [];
  for (let at = id, guard = 0; at && guard < 20; guard++) {
    const [r] = await siteDb.select({ id: F.id, name: F.name, parentId: F.parentId }).from(F).where(eq(F.id, at));
    if (!r) break;
    trail.unshift({ id: r.id, name: r.name });
    at = r.parentId;
  }
  return trail;
}

export async function folderExists(id: number): Promise<boolean> {
  const [r] = await siteDb.select({ id: F.id }).from(F).where(eq(F.id, id));
  return Boolean(r);
}

async function nameTaken(name: string, parentId: number | null, exceptId?: number): Promise<boolean> {
  const rows = await siteDb
    .select({ id: F.id })
    .from(F)
    .where(and(parentId === null ? isNull(F.parentId) : eq(F.parentId, parentId), sql`lower(${F.name}) = lower(${name})`));
  return rows.some((r) => r.id !== exceptId);
}

/** A new folder in `parentId` (null = the top). Returns its id. */
export async function createFolder(name: string, parentId: number | null, userId: number | null): Promise<number> {
  const n = folderName(name);
  if (parentId !== null && !(await folderExists(parentId))) throw new Error("That folder no longer exists");
  if (await nameTaken(n, parentId)) throw new Error(`There is already a folder called "${n}" here`);
  const [row] = await siteDb.insert(F).values({ name: n, parentId, createdBy: userId }).returning({ id: F.id });
  return row.id;
}

export async function renameFolder(id: number, name: string): Promise<void> {
  const n = folderName(name);
  const [r] = await siteDb.select({ parentId: F.parentId }).from(F).where(eq(F.id, id));
  if (!r) throw new Error("That folder no longer exists");
  if (await nameTaken(n, r.parentId, id)) throw new Error(`There is already a folder called "${n}" here`);
  await siteDb.update(F).set({ name: n }).where(eq(F.id, id));
}

/** Deletes an empty folder; one with pictures or folders in it is kept and the error says so. */
export async function deleteFolder(id: number): Promise<void> {
  const [f] = (await siteDb.select({ id: F.id, parentId: F.parentId }).from(F).where(eq(F.id, id))) ?? [];
  if (!f) return;
  const [inside] = await listFolders(f.parentId).then((all) => all.filter((x) => x.id === id));
  if (inside && (inside.pictures || inside.folders)) throw new Error("Move or delete what is in this folder first");
  await siteDb.delete(F).where(eq(F.id, id));
}

/** Files pictures in a folder (null = the top of the library). */
export async function moveMedia(ids: number[], folderId: number | null): Promise<number> {
  if (!ids.length) return 0;
  if (folderId !== null && !(await folderExists(folderId))) throw new Error("That folder no longer exists");
  const rows = await siteDb.update(M).set({ folderId }).where(inArray(M.id, ids)).returning({ id: M.id });
  return rows.length;
}

/** The folder a campaign's banners go in: Campaigns › {name}, made when missing. */
export async function campaignFolder(name: string, userId: number | null): Promise<number> {
  const [root] = await siteDb.select({ id: F.id }).from(F).where(and(isNull(F.parentId), sql`lower(${F.name}) = 'campaigns'`));
  const rootId = root?.id ?? (await createFolder("Campaigns", null, userId));
  const n = folderName(name);
  const [mine] = await siteDb.select({ id: F.id }).from(F).where(and(eq(F.parentId, rootId), sql`lower(${F.name}) = lower(${n})`));
  return mine?.id ?? (await createFolder(n, rootId, userId));
}
