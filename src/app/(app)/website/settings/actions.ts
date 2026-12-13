"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import type { SiteBrand } from "@/lib/website/contract";
import { revalidateSite } from "@/lib/website/revalidate";
import { importSearch, saveGsc, testGsc } from "@/lib/website/gsc";
import { parsePins } from "@/lib/website/blog-trending";
import { saveBlogSettings, saveBrand } from "@/lib/website/settings";
import { saveStore } from "@/lib/website/store";
import { EMIRATES, PAYMENT_METHODS, type StoreSettings } from "@/lib/website/store-core";
import { dubaiDay } from "@/lib/website/traffic";
import { parseInput } from "@/lib/user-error";
import { checkMerchantFeed, saveMerchant } from "@/lib/website/merchant";
import { GOOGLE_CATEGORIES, type MerchantSettings } from "@/lib/website/merchant-core";
import { checkOpenAIFeed, portalOpenAIFeed, saveOpenAIFeedSettings } from "@/lib/website/openai-feed";
import { toJsonl, type OpenAIFeedSettings } from "@/lib/website/openai-feed-core";

const text = (max: number) => z.string().trim().max(max);

const brandSchema = z.object({
  name: text(80).min(2, "Enter the site name"),
  tagline: text(120).min(2, "Enter a tagline"),
  subline: text(200),
  email: z.union([z.literal(""), z.email("Enter a valid email")]),
  phone: text(40),
  whatsapp: text(40),
  address: text(200),
  ctaLabel: text(40).min(2, "Enter the button text"),
  hours: text(120).optional(),
  mapUrl: z.union([z.literal(""), z.string().trim().regex(/^https:\/\/\S+$/, "The map link must start with https://")]).optional(),
  whatsappChannel: z.union([z.literal(""), z.string().trim().regex(/^https:\/\/(www\.)?whatsapp\.com\/channel\/\S+$/, "The WhatsApp Channel link looks like https://whatsapp.com/channel/...")]).optional(),
  profiles: text(1500)
    .optional()
    .refine((v) => !v || v.split(/\s+/).every((u) => /^https:\/\/\S+$/.test(u)), "Each company profile link must start with https://"),
});

/** Brand and contact details shown on every page of the site. Admins only; the site refreshes right away. */
export async function updateBrand(input: SiteBrand): Promise<Result<{ siteRefreshed: boolean }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can change the site's details.");
    await saveBrand(brandSchema.parse(input), me.id);
    revalidatePath("/website", "layout");
    return { siteRefreshed: await revalidateSite(["settings"]) };
  });
}

// ---------- Google Search Console (W.9) ----------

const gscSchema = z.object({ property: text(200), key: z.string().max(20_000) });

/** Saves the Search Console property and, when pasted, a new service account key (stored encrypted). Admins only. */
export async function saveGscAction(input: z.infer<typeof gscSchema>): Promise<Result<{ clientEmail: string }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can connect Search Console.");
    const v = parseInput(gscSchema, input);
    const saved = await saveGsc(v.property, v.key, me.id).catch((e: Error) => {
      throw new Problem(e.message);
    });
    revalidatePath("/website/settings", "layout");
    return { clientEmail: saved.clientEmail };
  });
}

/** Asks Google for the last week without storing anything, to prove the key and the property access work. */
export async function testGscAction(): Promise<Result<{ rows: number; clicks: number }>> {
  return attempt(async () => {
    await assertApp("website");
    return testGsc().catch((e: Error) => {
      throw new Problem(e.message);
    });
  });
}

/** Imports the last 7 days now (the worker does the daily import and the first 16-month backfill). */
export async function importGscNowAction(): Promise<Result<{ rows: number }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can run the import.");
    const back = (n: number) => dubaiDay(new Date(Date.now() - n * 86400_000));
    const rows = await importSearch(back(8), back(1)).catch((e: Error) => {
      throw new Problem(e.message);
    });
    revalidatePath("/website", "layout");
    return { rows };
  });
}

// ---------- Store (S.3) ----------

const storeSchema = z.object({
  markupPercent: z.number().min(0, "The markup cannot be negative").max(200),
  payments: z.array(z.enum(PAYMENT_METHODS)).min(1, "Leave at least one way to pay"),
  bankDetails: text(1000),
  deliveryNote: text(300),
  reviewUrl: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "The review link must be a full https:// address" })]),
  mailUserId: z.number().int().positive().nullable(),
  notifyEmail: z.union([z.literal(""), z.email("Enter a valid email for new orders")]),
  webOrderOwnerId: z.number().int().positive().nullable(),
  exportOwnerId: z.number().int().positive().nullable(),
  returnDays: z.number().int().min(0, "Return days cannot be negative").max(365),
  uaeOnlyPayments: z.boolean(),
  abroadWhatsApp: z.boolean(),
  delivery: z.object({
    fee: z.number().min(0, "The delivery charge cannot be negative").max(5000),
    freeAbove: z.number().min(0).max(1_000_000),
    // partialRecord: zod 4's record over an enum needs every key, which made every save fail (2026-12-02)
    emirateFees: z.partialRecord(z.enum(EMIRATES), z.number().min(0, "A delivery charge cannot be negative").max(5000)),
    emirateFreeAbove: z.partialRecord(z.enum(EMIRATES), z.number().min(0, "A free-delivery amount cannot be negative").max(1_000_000)).default({}),
  }),
});

/** Markup, ways to pay, bank details and the store mailbox. Admins only; checkout picks it up straight away, and the site's
 * delivery charges (/shipping, product pages, the Google feed) are refreshed. */
export async function saveStoreAction(input: StoreSettings): Promise<Result<{ siteRefreshed: boolean }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can change the store settings.");
    const v = parseInput(storeSchema, input);
    if (v.payments.includes("bank") && !v.bankDetails.trim()) throw new Problem("Add the bank details, or switch Bank transfer off.");
    await saveStore(v, me.id);
    revalidatePath("/website/settings", "layout");
    return { siteRefreshed: await revalidateSite(["store", "catalog", "merchant"]) };
  });
}

// ---------- Google Merchant Center (owner 2026-12-02) ----------

const days = z.number().int().min(0).max(30);
const merchantSchema = z
  .object({
    enabled: z.boolean(),
    categories: z.record(z.string().regex(/^[a-z0-9-]{1,80}$/), z.object({ include: z.boolean(), googleCategory: z.union([z.literal(""), z.enum(GOOGLE_CATEGORIES.map((c) => c.id) as [string, ...string[]])]) })),
    excluded: z.array(text(120)).max(2000),
    backorderDays: z.number().int().min(0).max(365, "Backorder dates can be at most a year ahead"),
    shipping: z.object({ enabled: z.boolean(), minHandlingDays: days, maxHandlingDays: days, minTransitDays: days, maxTransitDays: days }),
    maxItems: z.number().int().min(0, "The item limit cannot be negative").max(150_000, "Google's own limit is 150,000 products").default(0),
  })
  .refine((v) => v.shipping.minHandlingDays <= v.shipping.maxHandlingDays && v.shipping.minTransitDays <= v.shipping.maxTransitDays, "The fewest days cannot be more than the most days");

/** What goes into /feed/google.xml. Admins only; the site's feed refreshes straight away. */
export async function saveMerchantAction(input: MerchantSettings): Promise<Result<{ siteRefreshed: boolean }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can change the Google Merchant Center settings.");
    const v = parseInput(merchantSchema, { ...input, excluded: input.excluded.map((x) => x.trim()).filter(Boolean) });
    await saveMerchant(v, me.id);
    revalidatePath("/website/settings", "layout");
    return { siteRefreshed: await revalidateSite(["merchant"]) };
  });
}

/** Rebuilds the feed on the site now (Google reads it on its next fetch) and checks every item, pictures included. */
export async function regenerateMerchantAction(): Promise<Result<{ siteRefreshed: boolean; included: number; skipped: number; warnings: number }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    const siteRefreshed = await revalidateSite(["merchant"]);
    const check = await checkMerchantFeed(me.id);
    revalidatePath("/website/settings", "layout");
    return { siteRefreshed, included: check.included, skipped: check.skipped.length, warnings: check.warnings.length };
  });
}

// ---------- ChatGPT product feed (owner 2026-12-09) ----------

const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use a two-letter country code, e.g. AE");
const openaiSchema = z.object({
  enabled: z.boolean(),
  sellerName: text(70).min(2, "Enter the seller name"),
  storeCountry: country,
  targetCountries: z.array(country).min(1, "Pick at least one country you sell to").max(10),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, e.g. AED"),
  marketConfirmed: z.boolean(),
  searchEligible: z.boolean(),
  shipsSoon: z.enum(["backorder", "exclude"]),
  onOrder: z.enum(["backorder", "exclude"]),
  stockFreshDays: z.number().int().min(0).max(365, "Use at most 365 days"),
  staleStock: z.enum(["unknown", "exclude"]),
  excluded: z.array(text(120)).max(2000),
});

/** What goes into /feeds/openai/products.*. Admins only; the site's copy refreshes straight away. */
export async function saveOpenAIFeedAction(input: OpenAIFeedSettings): Promise<Result<{ siteRefreshed: boolean }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can change the ChatGPT product feed settings.");
    const v = parseInput(openaiSchema, { ...input, excluded: input.excluded.map((x) => x.trim()).filter(Boolean) });
    await saveOpenAIFeedSettings({ ...v, targetCountries: [...new Set(v.targetCountries)] }, me.id);
    revalidatePath("/website/settings", "layout");
    return { siteRefreshed: await revalidateSite(["openai-feed"]) };
  });
}

/** Refreshes the site's copy of the feed now and checks every row, picture files included. */
export async function validateOpenAIFeedAction(): Promise<Result<{ siteRefreshed: boolean; included: number; errors: number; warnings: number }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    const siteRefreshed = await revalidateSite(["openai-feed"]);
    const check = await checkOpenAIFeed(me.id);
    revalidatePath("/website/settings", "layout");
    const run = check.runs[0];
    return { siteRefreshed, included: check.summary.included, errors: run.errors, warnings: run.warnings };
  });
}

/** The first rows exactly as the JSONL file has them, for Preview. */
export async function previewOpenAIFeedAction(): Promise<Result<{ text: string; total: number }>> {
  return attempt(async () => {
    await assertApp("website");
    const records = await portalOpenAIFeed();
    return { text: toJsonl(records.slice(0, 5)), total: records.length };
  });
}

// ---------- Blog: trending searches (owner 2026-12-06) ----------

/** Pins ("label | /path" lines) and searches never shown. Admins only; the blog shows them at its next refresh. */
export async function saveBlogSettingsAction(input: { pins: string; hidden: string }): Promise<Result<{ pins: number; hidden: number; siteRefreshed: boolean }>> {
  return attempt(async () => {
    const me = await assertApp("website");
    if (me.role !== "admin") throw new Problem("Only an admin can change the blog settings.");
    const v = parseInput(z.object({ pins: text(4000), hidden: text(4000) }), input);
    const pins = parsePins(v.pins);
    const hidden = [...new Set(v.hidden.split(/\r?\n/).map((h) => h.trim().toLowerCase()).filter(Boolean))].slice(0, 200);
    await saveBlogSettings({ pins, hidden }, me.id);
    revalidatePath("/website/settings", "layout");
    return { pins: pins.length, hidden: hidden.length, siteRefreshed: await revalidateSite(["posts"]) };
  });
}
