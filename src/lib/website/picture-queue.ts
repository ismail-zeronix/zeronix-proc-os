import "server-only";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { MAX_IMAGE_BYTES, saveSiteImageData } from "./catalog";
import { galleryLinks } from "./listing-import";
import {
  MAX_ATTEMPTS,
  MAX_PICTURES,
  PICTURE_GAP_MS,
  PICTURE_JITTER_MS,
  PRODUCT_GAP_MS,
  PRODUCT_JITTER_MS,
  judge,
  pauseMs,
  readState,
  withJitter,
  type PictureQueueState,
  type PictureQueueStatus,
} from "./picture-queue-core";
import type { SiteImage } from "./types";

/**
 * Pictures for products made by "Import listing": the worker reads one queued product's listing page at a time, takes
 * the first MAX_PICTURES gallery pictures (galleryLinks) and saves them under our own file names, the first as the
 * main picture. Slow on purpose: one product page every 2–3 minutes, a few seconds between pictures, an honest user
 * agent. When the shop refuses us (403/429, a Cloudflare browser check) the whole queue pauses (30 min, then 1 h, 2 h …
 * up to 12 h) instead of trying to get around it. The pause is kept in site_settings, so a restart does not knock again.
 * Rules and timings: picture-queue-core.ts.
 */

const Q = siteSchema.sitePictureQueue;
const P = siteSchema.siteProducts;
const S = siteSchema.siteSettings;
const STATE_KEY = "picture_queue";
/** A "fetching" row not touched for this long was left by a restart: it goes back in line. */
const STALE_MS = 10 * 60_000;
const UA = "Mozilla/5.0 (compatible; ZeronixCatalog/1.0; +https://zeronixtech.com)";
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const g = globalThis as unknown as { __picturesBusy?: boolean };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Refused extends Error {
  constructor(
    message: string,
    readonly askedMs: number | null,
  ) {
    super(message);
  }
}
class GiveUp extends Error {}

async function getState(): Promise<PictureQueueState> {
  const [row] = await siteDb.select({ value: S.value }).from(S).where(eq(S.key, STATE_KEY)).limit(1);
  return readState(row?.value);
}

async function setState(state: PictureQueueState): Promise<void> {
  const value = { ...state } as Record<string, unknown>;
  await siteDb.insert(S).values({ key: STATE_KEY, value }).onConflictDoUpdate({ target: S.key, set: { value, updatedAt: new Date() } });
}

/** One request to the shop; a refusal or a lasting error is thrown, anything else that is not OK is a "retry" Error. */
async function get(url: string, accept: string, referer?: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "en", ...(referer ? { Referer: referer } : {}) },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new Error(`no answer from the shop (${(e as Error).name === "TimeoutError" ? "timed out" : (e as Error).message})`);
  }
  const verdict = judge(res.status, res.headers);
  if (verdict.kind === "ok") return res;
  void res.body?.cancel().catch(() => {});
  if (verdict.kind === "refused") throw new Refused(verdict.reason, verdict.retryAfterMs);
  if (verdict.kind === "give-up") throw new GiveUp(verdict.reason);
  throw new Error(verdict.reason);
}

/** Reads the page and saves up to MAX_PICTURES pictures, telling the queue row how far it got. */
async function picturesFor(productId: number, pageUrl: string, alt: string): Promise<SiteImage[]> {
  const page = await get(pageUrl, "text/html,application/xhtml+xml");
  const links = galleryLinks(await page.text(), MAX_PICTURES);
  if (!links.length) throw new GiveUp("no pictures found on the product page");
  await siteDb.update(Q).set({ found: links.length, updatedAt: new Date() }).where(eq(Q.productId, productId));
  const source = new URL(pageUrl).hostname;
  const images: SiteImage[] = [];
  for (const link of links) {
    await wait(withJitter(PICTURE_GAP_MS, PICTURE_JITTER_MS));
    let res: Response;
    try {
      res = await get(link, "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", pageUrl);
    } catch (e) {
      // the shop stopped answering half way: keep what we have rather than download it all again later
      if (e instanceof Refused && images.length) break;
      if (e instanceof Refused) throw e;
      continue;
    }
    const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!TYPES[mime]) continue;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length < 1000 || data.length > MAX_IMAGE_BYTES) continue;
    images.push(await saveSiteImageData(data, mime, `${alt.slice(0, 80)} ${images.length + 1}.${TYPES[mime]}`, alt, null, source));
    await siteDb.update(Q).set({ pictures: images.length, updatedAt: new Date() }).where(eq(Q.productId, productId));
  }
  if (!images.length) throw new Error("none of the pictures could be downloaded");
  return images;
}

/**
 * One run, every minute from the worker: at most one product page, and only when the queue is not paused and the gap
 * since the last product has passed. Returns 1 when a product got pictures.
 */
export async function runPictureQueue(): Promise<number> {
  if (g.__picturesBusy) return 0;
  g.__picturesBusy = true;
  try {
    // a product left half done by a restart goes back to the front of the line
    await siteDb
      .update(Q)
      .set({ status: "queued", pictures: 0, found: 0 })
      .where(and(eq(Q.status, "fetching"), lt(Q.updatedAt, new Date(Date.now() - STALE_MS))));

    const state = await getState();
    const now = Date.now();
    if (state.pausedUntil && Date.parse(state.pausedUntil) > now) return 0;
    if (state.nextAt && Date.parse(state.nextAt) > now) return 0;

    const rows = await siteDb
      .select({ productId: Q.productId, pageUrl: Q.pageUrl, attempts: Q.attempts, updatedAt: Q.updatedAt, name: P.name, images: P.images })
      .from(Q)
      .innerJoin(P, eq(P.id, Q.productId))
      .where(eq(Q.status, "queued"))
      .orderBy(asc(Q.updatedAt), asc(Q.productId))
      .limit(25);
    for (const row of rows) {
      // pictures added by hand meanwhile win: nothing is fetched
      if (row.images.length) {
        await siteDb.update(Q).set({ status: "done", pictures: 0, error: "had pictures already", updatedAt: new Date() }).where(eq(Q.productId, row.productId));
        continue;
      }
      await siteDb.update(Q).set({ status: "fetching", pictures: 0, found: 0, error: "", updatedAt: new Date() }).where(eq(Q.productId, row.productId));
      let got = 0;
      const next: PictureQueueState = { ...state, pausedUntil: null, reason: "", nextAt: new Date(Date.now() + withJitter(PRODUCT_GAP_MS, PRODUCT_JITTER_MS)).toISOString() };
      try {
        const images = await picturesFor(row.productId, row.pageUrl, row.name);
        await siteDb
          .update(P)
          .set({ images, updatedAt: new Date() })
          .where(and(eq(P.id, row.productId), sql`jsonb_array_length(${P.images}) = 0`));
        await siteDb.update(Q).set({ status: "done", pictures: images.length, error: "", updatedAt: new Date() }).where(eq(Q.productId, row.productId));
        next.refusals = 0;
        got = 1;
      } catch (e) {
        const message = (e as Error).message.slice(0, 300);
        if (e instanceof Refused) {
          // not the product's fault: it keeps its place at the front, and the whole queue stays away for a while
          next.refusals = state.refusals + 1;
          next.pausedUntil = new Date(Date.now() + pauseMs(next.refusals, e.askedMs)).toISOString();
          next.reason = message;
          await siteDb.update(Q).set({ status: "queued", pictures: 0, found: 0, updatedAt: row.updatedAt }).where(eq(Q.productId, row.productId));
        } else if (e instanceof GiveUp || row.attempts + 1 >= MAX_ATTEMPTS) {
          await siteDb.update(Q).set({ status: "failed", attempts: row.attempts + 1, error: message, updatedAt: new Date() }).where(eq(Q.productId, row.productId));
        } else {
          // may pass: back of the line, tried again later
          await siteDb
            .update(Q)
            .set({ status: "queued", pictures: 0, found: 0, attempts: row.attempts + 1, error: `Try ${row.attempts + 1} of ${MAX_ATTEMPTS} failed: ${message}`, updatedAt: new Date() })
            .where(eq(Q.productId, row.productId));
        }
      }
      await setState(next);
      return got;
    }
    return 0;
  } finally {
    g.__picturesBusy = false;
  }
}

/** The progress bar above the Products table. */
export async function pictureQueueStatus(): Promise<PictureQueueStatus> {
  // the current run: the products still waiting, plus those finished since the oldest waiting one was queued
  // (none waiting: no run)
  const res = await siteDb.execute<{ total: number; done: number; failed: number; waiting: number; failed_all: number }>(sql`
    select count(*) filter (where q.status in ('queued', 'fetching') or q.updated_at >= w.start)::int as total,
           count(*) filter (where q.status = 'done' and q.updated_at >= w.start)::int as done,
           count(*) filter (where q.status = 'failed' and q.updated_at >= w.start)::int as failed,
           count(*) filter (where q.status in ('queued', 'fetching'))::int as waiting,
           count(*) filter (where q.status = 'failed')::int as failed_all
      from site_picture_queue q
      cross join (select min(queued_at) as start from site_picture_queue where status in ('queued', 'fetching')) w
  `);
  const r = res.rows[0];
  const state = await getState();
  const base = { pausedUntil: state.pausedUntil, reason: state.reason, nextAt: state.nextAt, failedAll: Number(r?.failed_all ?? 0) };
  if (!r || !Number(r.waiting)) return { ...base, total: 0, done: 0, failed: 0, waiting: 0, current: null };
  const [current] = await siteDb
    .select({ productId: Q.productId, name: P.name, pictures: Q.pictures, found: Q.found })
    .from(Q)
    .innerJoin(P, eq(P.id, Q.productId))
    .where(eq(Q.status, "fetching"))
    .limit(1);
  return { ...base, total: Number(r.total), done: Number(r.done), failed: Number(r.failed), waiting: Number(r.waiting), current: current ?? null };
}

/**
 * Retry: failed products go back in the queue with fresh tries, and a pause is lifted so the worker tries within a
 * minute. A refusal right after pauses again, for longer (the count of refusals in a row is kept).
 */
export async function retryPictureQueue(): Promise<number> {
  const now = new Date();
  const rows = await siteDb
    .update(Q)
    .set({ status: "queued", pictures: 0, found: 0, attempts: 0, error: "", queuedAt: now, updatedAt: now })
    .where(eq(Q.status, "failed"))
    .returning({ id: Q.productId });
  const state = await getState();
  await setState({ ...state, pausedUntil: null, reason: "", nextAt: null });
  return rows.length;
}
