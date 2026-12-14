import "server-only";
import { eq, inArray } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { CONTRACT_VERSION, type SiteOpenAIFeedResponse } from "./contract";
import { siteFiles } from "./media";
import { getMerchant, merchantRows } from "./merchant";
import { buildOpenAIFeed, FEED_CODES, marketStatus, OPENAI_DEFAULTS, publicRecord, specGtin, toJsonl, validGtin, type FeedIssue, type OpenAIFeedSettings, type PictureInfo } from "./openai-feed-core";
import { getStore } from "./store";

/**
 * ChatGPT product feed (owner 2026-12-09): settings (site_settings "openai_feed"), the records the site serves as
 * /feeds/openai/products.jsonl and .csv, and the last check with a short run log (site_settings "openai_feed_check").
 * No job queue: like the Google feed, the site caches the portal's answer (10 minutes, and at once on Validate or a
 * product change through the "catalog" tag), and answers 503 rather than an empty feed when the portal is away.
 */

const S = siteSchema;

export const SITE_PUBLIC_URL = (process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "");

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

export async function getOpenAIFeedSettings(): Promise<OpenAIFeedSettings> {
  const saved = ((await readSetting("openai_feed")) ?? {}) as Partial<OpenAIFeedSettings>;
  return { ...OPENAI_DEFAULTS, ...saved, targetCountries: saved.targetCountries?.length ? saved.targetCountries : OPENAI_DEFAULTS.targetCountries, excluded: saved.excluded ?? [] };
}

export async function saveOpenAIFeedSettings(value: OpenAIFeedSettings, userId: number) {
  await writeSetting("openai_feed", value, userId);
}

/** Main-picture types in one query (no web requests: the pictures are our own files, so there is nothing to fetch). */
async function pictureTypes(fileIds: number[]): Promise<Map<number, PictureInfo>> {
  const ids = [...new Set(fileIds)];
  const files = ids.length ? await siteDb.select({ id: S.siteMedia.id, mime: S.siteMedia.mime }).from(S.siteMedia).where(inArray(S.siteMedia.id, ids)) : [];
  return new Map(files.map((f) => [f.id, { mime: f.mime }]));
}

async function build() {
  const [rows, settings, merchant, store] = await Promise.all([merchantRows(), getOpenAIFeedSettings(), getMerchant(), getStore()]);
  const pictures = await pictureTypes(rows.flatMap((r) => (r.images[0]?.fileId ? [r.images[0].fileId] : [])));
  const feed = buildOpenAIFeed(rows, settings, merchant, { siteUrl: SITE_PUBLIC_URL, delivery: store.delivery, returnDays: store.returnDays }, pictures);
  return { rows, settings, ...feed };
}

/** What the site writes as JSONL or CSV. `ready` is false while the market is not confirmed by OpenAI. */
export async function publicOpenAIFeed(): Promise<SiteOpenAIFeedResponse> {
  const { settings, records, rows } = await build();
  const market = marketStatus(settings);
  const included = new Set(records.map((r) => r.productId));
  const updated = rows.filter((r) => included.has(r.id)).reduce((t, r) => Math.max(t, r.updatedAt.getTime()), 0);
  return {
    contract: CONTRACT_VERSION,
    enabled: settings.enabled,
    ready: market.ready,
    status: market.ready ? market.label : market.reason,
    updatedAt: updated ? new Date(updated).toISOString() : null,
    records: records.map(publicRecord),
  };
}

/** The full feed for the portal's own Preview / Download (works with the public feed switched off). */
export async function portalOpenAIFeed() {
  const { records } = await build();
  return records.map(publicRecord);
}

export interface OpenAIFeedSummary {
  published: number;
  included: number;
  excluded: number;
  /** Products with at least one error (left out) that is a data problem, not a choice in the settings. */
  withErrors: number;
  missingIdentifiers: number;
  missingPrices: number;
  missingImages: number;
  unknownAvailability: number;
  /** JSONL bytes. */
  size: number;
}

export interface OpenAIFeedRun {
  at: string;
  by: number | null;
  ok: boolean;
  ms: number;
  included: number;
  errors: number;
  warnings: number;
  error?: string;
}

export interface OpenAIFeedCheck {
  at: string;
  summary: OpenAIFeedSummary;
  issues: FeedIssue[];
  /** By category slug: how many products go in. */
  byCategory: Record<string, number>;
  /** Newest first, at most 20. */
  runs: OpenAIFeedRun[];
}

/** Codes that come from a choice in the settings rather than a problem with the product's data. */
const CHOICES = new Set(["LEFT_OUT", "SHIPS_SOON_LEFT_OUT", "ON_ORDER_LEFT_OUT", "PRICE_ON_REQUEST"]);

export async function lastOpenAIFeedCheck(): Promise<OpenAIFeedCheck | null> {
  return ((await readSetting("openai_feed_check")) as OpenAIFeedCheck | undefined) ?? null;
}

/**
 * "Validate": builds the feed as OpenAI would read it, opens every main picture file, counts what is missing, and keeps
 * the result plus a run log entry. A failed run is logged and the previous result is kept.
 */
export async function checkOpenAIFeed(userId: number | null): Promise<OpenAIFeedCheck> {
  const started = Date.now();
  const previous = await lastOpenAIFeedCheck();
  const runs = previous?.runs ?? [];
  try {
    const { rows, records, issues } = await build();
    // the picture files themselves: a type in the database but no readable file would show a broken image
    const files = await siteDb
      .select({ id: S.siteMedia.id, storedName: S.siteMedia.storedName })
      .from(S.siteMedia)
      .where(inArray(S.siteMedia.id, records.length ? records.map((r) => Number(r.image_url.split("/").pop())) : [0]));
    const unreadable = new Set<number>();
    for (const f of files) if (!(await siteFiles.read(f.storedName).catch(() => null))) unreadable.add(f.id);
    for (const rec of records) {
      const fileId = Number(rec.image_url.split("/").pop());
      if (!unreadable.has(fileId)) continue;
      const r = rows.find((x) => x.id === rec.productId)!;
      const c = FEED_CODES.PICTURE_UNREADABLE;
      issues.push({ productId: r.id, itemId: rec.item_id, slug: r.slug, name: r.name, categorySlug: r.categorySlug, code: "PICTURE_UNREADABLE", severity: c.severity, message: c.message, fix: c.fix });
    }
    const errored = new Set(issues.filter((i) => i.severity === "error").map((i) => i.productId));
    const summary: OpenAIFeedSummary = {
      published: rows.length,
      included: records.length,
      excluded: errored.size,
      withErrors: new Set(issues.filter((i) => i.severity === "error" && !CHOICES.has(i.code)).map((i) => i.productId)).size,
      missingIdentifiers: rows.filter((r) => !r.mpn.trim() && !validGtin(r.gtin?.trim() || specGtin(r.specs))).length,
      missingPrices: rows.filter((r) => r.priceMode !== "public" || !(Number(r.listPrice ?? 0) > 0)).length,
      missingImages: rows.filter((r) => !r.images[0]?.fileId).length + issues.filter((i) => i.code === "PICTURE_MISSING").length,
      unknownAvailability: records.filter((r) => r.availability === "unknown").length,
      size: Buffer.byteLength(toJsonl(records), "utf8"),
    };
    const byCategory: Record<string, number> = {};
    for (const rec of records) {
      const c = rows.find((x) => x.id === rec.productId)!.categorySlug;
      byCategory[c] = (byCategory[c] ?? 0) + 1;
    }
    const at = new Date().toISOString();
    const run: OpenAIFeedRun = { at, by: userId, ok: true, ms: Date.now() - started, included: records.length, errors: issues.filter((i) => i.severity === "error").length, warnings: issues.filter((i) => i.severity === "warning").length };
    const check: OpenAIFeedCheck = { at, summary, issues, byCategory, runs: [run, ...runs].slice(0, 20) };
    await writeSetting("openai_feed_check", check, userId);
    return check;
  } catch (e) {
    const run: OpenAIFeedRun = { at: new Date().toISOString(), by: userId, ok: false, ms: Date.now() - started, included: 0, errors: 0, warnings: 0, error: (e as Error).message.slice(0, 300) };
    if (previous) await writeSetting("openai_feed_check", { ...previous, runs: [run, ...runs].slice(0, 20) }, userId).catch(() => undefined);
    throw e;
  }
}
