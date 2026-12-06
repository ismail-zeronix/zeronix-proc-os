import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { siteDb, siteSchema } from "@/db/site";
import { allowedApps, appsForBusiness } from "@/lib/apps";
import { saveSiteImageData } from "./catalog";
import { HELPER_SHOP_HOST, hashHelperKey, mpnFromPageTitle, newHelperKey, userForKeyHash } from "./picture-helper-core";
import { revalidateSite } from "./revalidate";
import type { SiteImage } from "./types";

/**
 * The browser picture helper's server side: personal keys, and the pictures the helper sends from the product page the
 * owner opened in their own browser (browser-helper/). Rules: picture-helper-core.ts.
 */

const S = siteSchema.siteSettings;
const Q = siteSchema.sitePictureQueue;
const P = siteSchema.siteProducts;
const KEYS = "picture_helper_keys";
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

type KeyRows = Record<string, { hash: string; createdAt: string }>;

async function keyRows(): Promise<KeyRows> {
  const [row] = await siteDb.select({ value: S.value }).from(S).where(eq(S.key, KEYS)).limit(1);
  return (row?.value ?? {}) as KeyRows;
}

/** A new key for this user, replacing (and so revoking) the old one. The key itself is shown once and never stored. */
export async function createHelperKey(userId: number): Promise<string> {
  const key = newHelperKey();
  const value = { ...(await keyRows()), [String(userId)]: { hash: hashHelperKey(key), createdAt: new Date().toISOString() } };
  await siteDb.insert(S).values({ key: KEYS, value, updatedBy: userId }).onConflictDoUpdate({ target: S.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  return key;
}

/** When this user's current key was made, or null when they have none. */
export async function helperKeyCreatedAt(userId: number): Promise<string | null> {
  return (await keyRows())[String(userId)]?.createdAt ?? null;
}

/** The key's user, if still active and allowed the Website app; null otherwise. */
export async function helperUser(key: string): Promise<{ id: number; name: string } | null> {
  const id = userForKeyHash(await keyRows(), key);
  if (id === null) return null;
  const [row] = await db
    .select({ name: schema.users.name, role: schema.users.role, isActive: schema.users.isActive, apps: schema.users.apps, isFounder: schema.users.isFounder, businessType: schema.organizations.businessType })
    .from(schema.users)
    .leftJoin(schema.organizations, eq(schema.organizations.id, schema.users.organizationId))
    .where(eq(schema.users.id, id))
    .limit(1);
  if (!row?.isActive) return null;
  const apps = appsForBusiness(allowedApps({ role: row.role, apps: row.apps, founder: row.isFounder }), row.businessType);
  return apps.includes("website") ? { id, name: row.name } : null;
}

export interface DropFile {
  data: Buffer;
  mime: string;
}

export type DropResult =
  | { ok: true; product: { id: number; name: string }; saved: number; next: { name: string; pageUrl: string } | null }
  | { ok: false; error: string; next: { name: string; pageUrl: string } | null };

/** The next product still waiting for pictures (queued first, then failed), other than `exceptId`. */
async function nextWaiting(exceptId: number): Promise<{ name: string; pageUrl: string } | null> {
  const [row] = await siteDb
    .select({ name: P.name, pageUrl: Q.pageUrl })
    .from(Q)
    .innerJoin(P, eq(P.id, Q.productId))
    .where(and(inArray(Q.status, ["queued", "failed"]), sql`${Q.productId} <> ${exceptId}`, sql`jsonb_array_length(${P.images}) = 0`))
    .orderBy(sql`${Q.status} = 'failed'`, asc(Q.updatedAt), asc(Q.productId))
    .limit(1);
  return row ?? null;
}

/**
 * Pictures sent by the helper for one shop page (already checked: shopPageUrl). The product is the one queued with this
 * page, else the one with the title's part number. A product that has pictures already keeps them.
 */
export async function dropPictures(input: { userId: number; userName: string; pageUrl: string; title: string; files: DropFile[] }): Promise<DropResult> {
  const bare = input.pageUrl.replace(/\/+$/, "");
  const [queued] = await siteDb
    .select({ id: P.id, name: P.name, status: P.status, pictures: sql<number>`jsonb_array_length(${P.images})` })
    .from(Q)
    .innerJoin(P, eq(P.id, Q.productId))
    .where(sql`rtrim(${Q.pageUrl}, '/') = ${bare}`)
    .limit(1);
  const mpn = mpnFromPageTitle(input.title);
  const [byMpn] = queued || !mpn ? [] : await siteDb.select({ id: P.id, name: P.name, status: P.status, pictures: sql<number>`jsonb_array_length(${P.images})` }).from(P).where(sql`lower(${P.mpn}) = lower(${mpn})`).limit(1);
  const product = queued ?? byMpn;
  if (!product) return { ok: false, error: mpn ? `Part number ${mpn} is not in the catalog: import it first (Import listing).` : "This product is not in the catalog: import it first (Import listing).", next: await nextWaiting(0) };
  if (product.pictures > 0) return { ok: false, error: `${product.name} already has ${product.pictures} picture(s). Nothing was changed.`, next: await nextWaiting(product.id) };

  const images: SiteImage[] = [];
  for (const f of input.files) {
    images.push(await saveSiteImageData(f.data, f.mime, `${product.name.slice(0, 80)} ${images.length + 1}.${EXT[f.mime] ?? "jpg"}`, product.name, input.userId, HELPER_SHOP_HOST));
  }
  const set = await siteDb
    .update(P)
    .set({ images, updatedAt: new Date() })
    .where(and(eq(P.id, product.id), sql`jsonb_array_length(${P.images}) = 0`))
    .returning({ id: P.id });
  if (!set.length) return { ok: false, error: `${product.name} got pictures from somewhere else meanwhile. Nothing was changed.`, next: await nextWaiting(product.id) };
  await siteDb
    .update(Q)
    .set({ status: "done", pictures: images.length, found: images.length, error: `Sent from the browser by ${input.userName}`.slice(0, 300), updatedAt: new Date() })
    .where(eq(Q.productId, product.id));
  if (product.status === "published") await revalidateSite(["catalog"]).catch(() => false);
  return { ok: true, product: { id: product.id, name: product.name }, saved: images.length, next: await nextWaiting(product.id) };
}

/** The Picture helper page's list: products still waiting for pictures, queued first. */
export async function helperWaitingList(limit = 200) {
  return siteDb
    .select({ productId: Q.productId, name: P.name, mpn: P.mpn, status: Q.status, error: Q.error, pageUrl: Q.pageUrl })
    .from(Q)
    .innerJoin(P, eq(P.id, Q.productId))
    .where(and(inArray(Q.status, ["queued", "fetching", "failed"]), sql`jsonb_array_length(${P.images}) = 0`))
    .orderBy(sql`${Q.status} = 'failed'`, asc(Q.updatedAt), asc(Q.productId))
    .limit(limit);
}
