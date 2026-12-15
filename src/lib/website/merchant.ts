import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { CONTRACT_VERSION, type SiteMerchantFeedResponse } from "./contract";
import { siteFiles } from "./media";
import { buildMerchantFeed, imageSize, MERCHANT_DEFAULTS, MIN_IMAGE_SIDE, type MerchantIssue, type MerchantRow, type MerchantSettings, type SkipReason } from "./merchant-core";
import { getStore } from "./store";
import type { SiteImage, SiteSpecTemplate } from "./types";

/**
 * Google Merchant Center (owner 2026-12-02): the settings (site_settings "merchant"), the feed the site turns into
 * /feed/google.xml, and the last feed check (site_settings "merchant_check") shown in Website › Settings.
 */

const S = siteSchema;

async function readSetting(key: string): Promise<unknown> {
  const [row] = await siteDb.select({ value: S.siteSettings.value }).from(S.siteSettings).where(eq(S.siteSettings.key, key));
  return row?.value;
}

async function writeSetting(key: string, value: object, userId: number | null) {
  const v = value as Record<string, unknown>;
  await siteDb
    .insert(S.siteSettings)
    .values({ key, value: v, updatedBy: userId })
    .onConflictDoUpdate({ target: S.siteSettings.key, set: { value: v, updatedBy: userId, updatedAt: new Date() } });
}

export async function getMerchant(): Promise<MerchantSettings> {
  const saved = ((await readSetting("merchant")) ?? {}) as Partial<MerchantSettings>;
  return { ...MERCHANT_DEFAULTS, ...saved, shipping: { ...MERCHANT_DEFAULTS.shipping, ...saved.shipping }, categories: saved.categories ?? {}, excluded: saved.excluded ?? [] };
}

export async function saveMerchant(value: MerchantSettings, userId: number) {
  await writeSetting("merchant", value, userId);
}

/**
 * Published products in published categories, with what the feeds need: the one product source of every channel
 * (Google here, ChatGPT in openai-feed.ts). uaeAvailable and updatedAt are only used by the ChatGPT feed.
 */
export async function merchantRows(): Promise<(MerchantRow & { uaeAvailable: boolean; updatedAt: Date })[]> {
  const P = S.siteProducts;
  const C = S.siteCategories;
  const B = S.siteBrands;
  const rows = await siteDb
    .select({
      id: P.id,
      slug: P.slug,
      name: P.name,
      summary: P.summary,
      highlights: P.highlights,
      specs: P.specs,
      images: P.images,
      priceMode: P.priceMode,
      listPrice: P.listPrice,
      salePrice: P.salePrice,
      saleStartsAt: P.saleStartsAt,
      saleEndsAt: P.saleEndsAt,
      gtin: P.gtin,
      currency: P.currency,
      mpn: P.mpn,
      availability: P.availability,
      brand: B.name,
      category: C.name,
      categorySlug: C.slug,
      template: C.specTemplate,
      uaeAvailable: P.uaeAvailable,
      updatedAt: P.updatedAt,
    })
    .from(P)
    .innerJoin(C, eq(C.id, P.categoryId))
    .leftJoin(B, eq(B.id, P.brandId))
    .where(and(eq(P.status, "published"), eq(C.status, "published")))
    .orderBy(asc(C.name), asc(P.name));
  return rows.map((r) => ({
    ...r,
    specs: (r.specs ?? {}) as Record<string, string>,
    images: (r.images ?? []) as SiteImage[],
    brand: r.brand ?? "",
    template: (r.template as SiteSpecTemplate | null) ?? null,
  }));
}

async function feed() {
  const [rows, settings, store] = await Promise.all([merchantRows(), getMerchant(), getStore()]);
  return { settings, ...buildMerchantFeed(rows, settings, store.delivery) };
}

/** What the site turns into /feed/google.xml. */
export async function publicMerchantFeed(): Promise<SiteMerchantFeedResponse> {
  const { settings, items } = await feed();
  return { contract: CONTRACT_VERSION, enabled: settings.enabled, items: items.map(({ id, title, description, link, imageLink, additionalImageLinks, availability, availabilityDate, price, salePrice, salePriceEffectiveDate, currency, brand, mpn, gtin, identifierExists, productType, googleProductCategory, color, shipping }) => ({ id, title, description, link, imageLink, additionalImageLinks, availability, availabilityDate, price, salePrice, salePriceEffectiveDate, currency, brand, mpn, gtin, identifierExists, productType, googleProductCategory, color, shipping })) };
}

export interface MerchantCheck {
  at: string;
  included: number;
  skipped: (MerchantIssue & { reason: SkipReason })[];
  warnings: MerchantIssue[];
  /** By category slug: how many products go in. */
  byCategory: Record<string, number>;
}

/** Site categories for the settings table (published first). */
export async function merchantCategories(): Promise<{ slug: string; name: string; published: boolean }[]> {
  const rows = await siteDb.select({ slug: S.siteCategories.slug, name: S.siteCategories.name, status: S.siteCategories.status }).from(S.siteCategories).orderBy(asc(S.siteCategories.name));
  return rows.map((c) => ({ slug: c.slug, name: c.name, published: c.status === "published" })).sort((a, b) => Number(b.published) - Number(a.published));
}

export async function lastMerchantCheck(): Promise<MerchantCheck | null> {
  return ((await readSetting("merchant_check")) as MerchantCheck | undefined) ?? null;
}

/**
 * Builds the feed as Google will read it and measures every main picture (Google's 500 × 500 minimum), then keeps the
 * result for Website › Settings. Run by "Regenerate and check".
 */
export async function checkMerchantFeed(userId: number | null): Promise<MerchantCheck> {
  const { items, skipped, warnings } = await feed();
  const ids = [...new Set(items.map((i) => i.imageFileId))];
  const files = ids.length ? await siteDb.select({ id: S.siteMedia.id, storedName: S.siteMedia.storedName, mime: S.siteMedia.mime }).from(S.siteMedia).where(inArray(S.siteMedia.id, ids)) : [];
  const byId = new Map(files.map((f) => [f.id, f]));
  const sizes = new Map<number, string>();
  for (const id of ids) {
    const f = byId.get(id);
    if (!f) {
      sizes.set(id, "Main picture is missing from the media library");
      continue;
    }
    if (!/^image\/(jpeg|png|webp|gif|bmp|tiff)$/.test(f.mime)) {
      sizes.set(id, `Main picture is ${f.mime}: Google takes JPEG, PNG, WebP, GIF, BMP or TIFF`);
      continue;
    }
    const data = await siteFiles.read(f.storedName).catch(() => null);
    const size = data ? imageSize(new Uint8Array(data)) : null;
    if (!data) sizes.set(id, "Main picture file cannot be read");
    else if (size && (size.width < MIN_IMAGE_SIDE || size.height < MIN_IMAGE_SIDE)) sizes.set(id, `Main picture is ${size.width} × ${size.height}: Google needs at least ${MIN_IMAGE_SIDE} × ${MIN_IMAGE_SIDE} from 31 Jan 2027`);
  }
  const pictureIssues = items.flatMap((i) => {
    const text = sizes.get(i.imageFileId);
    if (!text) return [];
    return [{ productId: i.productId, slug: i.link.split("/").pop()!, name: i.title, categorySlug: i.link.split("/")[2], text }];
  });
  const byCategory: Record<string, number> = {};
  for (const i of items) {
    const c = i.link.split("/")[2];
    byCategory[c] = (byCategory[c] ?? 0) + 1;
  }
  const check: MerchantCheck = { at: new Date().toISOString(), included: items.length, skipped, warnings: [...pictureIssues, ...warnings], byCategory };
  await writeSetting("merchant_check", check, userId);
  return check;
}
