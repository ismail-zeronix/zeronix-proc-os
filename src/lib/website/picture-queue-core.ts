/**
 * Rules of the picture queue (picture-queue.ts), without a database so they can be tested: what an answer from the
 * shop means, how long to wait between products and how long to stay away when the shop refuses us.
 */

/** Pictures kept per product: the first few of the gallery, the first one the main picture. */
export const MAX_PICTURES = 4;
/** Tries per product for errors that may pass (timeouts, server errors) before it is marked Failed. */
export const MAX_ATTEMPTS = 3;
/** One product page at most every 2–3 minutes (about 25 an hour). */
export const PRODUCT_GAP_MS = 2 * 60_000;
export const PRODUCT_JITTER_MS = 60_000;
/** 4–7 seconds between two pictures of the same product. */
export const PICTURE_GAP_MS = 4_000;
export const PICTURE_JITTER_MS = 3_000;
/** The first pause when the shop refuses us; each refusal in a row doubles it, up to MAX_PAUSE_MS. */
export const FIRST_PAUSE_MS = 30 * 60_000;
export const MAX_PAUSE_MS = 12 * 3600_000;

/** What one answer means for the queue. */
export type Verdict =
  | { kind: "ok" }
  /** The shop does not want us now: stop everything and stay away (never work around it). */
  | { kind: "refused"; reason: string; retryAfterMs: number | null }
  /** May pass: try this product again later. */
  | { kind: "retry"; reason: string }
  /** Will not pass by trying again (page gone, not a picture). */
  | { kind: "give-up"; reason: string };

/** Retry-After as seconds or an HTTP date → milliseconds from now; null when missing or unreadable. */
export function retryAfterMs(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const s = Number(value);
  if (Number.isFinite(s) && s >= 0) return s * 1000;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

export function judge(status: number, headers: { get(name: string): string | null }, now = Date.now()): Verdict {
  if (status >= 200 && status < 300) return { kind: "ok" };
  const after = retryAfterMs(headers.get("retry-after"), now);
  // Cloudflare's "Just a moment…" page: the shop asks for a real browser. That is a no, not a puzzle to solve.
  if (headers.get("cf-mitigated")) return { kind: "refused", reason: `the shop asks for a browser check (Cloudflare challenge, ${status})`, retryAfterMs: after };
  if (status === 429) return { kind: "refused", reason: "the shop says we ask too often (429)", retryAfterMs: after };
  if (status === 403 || status === 401) return { kind: "refused", reason: `the shop refused us (${status})`, retryAfterMs: after };
  if (status === 404 || status === 410) return { kind: "give-up", reason: `the page is gone (${status})` };
  if (status === 503 && after !== null) return { kind: "refused", reason: "the shop is busy (503)", retryAfterMs: after };
  if (status >= 500 || status === 408) return { kind: "retry", reason: `the shop had an error (${status})` };
  return { kind: "give-up", reason: `the shop answered ${status}` };
}

/** How long to stay away after the n-th refusal in a row (1, 2, …): 30 min, 1 h, 2 h … 12 h, or longer if the shop asks. */
export function pauseMs(refusalsInARow: number, askedMs: number | null = null): number {
  const n = Math.max(1, refusalsInARow);
  const backoff = Math.min(MAX_PAUSE_MS, FIRST_PAUSE_MS * 2 ** Math.min(n - 1, 10));
  return Math.max(backoff, Math.min(askedMs ?? 0, 24 * 3600_000));
}

/** A wait of base plus up to jitter, so requests never come on a fixed beat. */
export function withJitter(base: number, jitter: number, rnd = Math.random): number {
  return base + Math.round(rnd() * jitter);
}

/** The queue's state between runs and across restarts (site_settings "picture_queue"). */
export interface PictureQueueState {
  /** ISO time: no request to the shop before then. */
  pausedUntil: string | null;
  /** Why it is paused, for the progress bar. */
  reason: string;
  /** Refusals in a row; a product fetched without one resets it. */
  refusals: number;
  /** ISO time: the next product page is not read before then (the gap between products). */
  nextAt: string | null;
}

export function readState(value: Record<string, unknown> | undefined): PictureQueueState {
  const v = value ?? {};
  const iso = (x: unknown) => (typeof x === "string" && Number.isFinite(Date.parse(x)) ? x : null);
  return {
    pausedUntil: iso(v.pausedUntil),
    reason: typeof v.reason === "string" ? v.reason : "",
    refusals: typeof v.refusals === "number" && v.refusals >= 0 ? Math.floor(v.refusals) : 0,
    nextAt: iso(v.nextAt),
  };
}

/** What the Products page shows above the table. */
export interface PictureQueueStatus {
  /** Products in the current run: queued since the oldest one still waiting, done, failed or waiting. */
  total: number;
  done: number;
  failed: number;
  waiting: number;
  /** Failed products in all (any run): what Retry puts back in the queue. */
  failedAll: number;
  current: { productId: number; name: string; pictures: number; found: number } | null;
  pausedUntil: string | null;
  reason: string;
  nextAt: string | null;
}

// ---------- the progress bar: how often the browser asks ----------

/** While a product's pictures are downloading. */
const BUSY_MS = 4000;
/** Queue waiting to start (after an import or Retry) and no gap known yet. */
const STARTING_MS = 15_000;

/**
 * When to ask the server again, or null to stop asking. Paused (the shop refused us, cooling off): stop until someone
 * presses Retry, which re-renders the bar and starts it again. Between products: once, when the gap is over.
 */
export function nextLook(s: PictureQueueStatus, now: number): number | null {
  if (!s.waiting) return null;
  if (s.current) return BUSY_MS;
  if (s.pausedUntil && Date.parse(s.pausedUntil) > now) return null;
  if (s.nextAt && Date.parse(s.nextAt) > now) return Math.min(Date.parse(s.nextAt) - now + 5_000, 5 * 60_000);
  return STARTING_MS;
}
