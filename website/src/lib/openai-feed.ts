import { createHash } from "node:crypto";
import type { SiteOpenAIFeedResponse, SiteOpenAIRecord } from "./contract";

/**
 * ChatGPT product feed files (OpenAI commerce file upload, Stable schema). The portal chooses the products and fills in
 * every field (src/lib/website/openai-feed-core.ts, which has the same writers: tests/website-openai-feed.test.ts keeps
 * the two the same); this only writes JSON Lines or CSV and the HTTP answer. Pure apart from the hash.
 */

export const OPENAI_FIELDS: (keyof SiteOpenAIRecord)[] = [
  "item_id",
  "title",
  "description",
  "url",
  "brand",
  "seller_name",
  "seller_url",
  "image_url",
  "additional_image_urls",
  "price",
  "availability",
  "target_countries",
  "store_country",
  "condition",
  "product_category",
  "mpn",
  "gtin",
  "color",
  "weight",
  "item_weight_unit",
  "shipping_price",
  "accepts_returns",
  "return_deadline_in_days",
  "return_policy",
  "is_eligible_search",
  "is_ads_eligible",
  "is_eligible_checkout",
];

function ordered(rec: SiteOpenAIRecord): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of OPENAI_FIELDS) if (rec[k] !== undefined) out[k] = rec[k];
  return out;
}

/** One complete UTF-8 JSON object per line, no enclosing array, newline at the end. */
export function toJsonl(records: SiteOpenAIRecord[]): string {
  return records.map((r) => JSON.stringify(ordered(r))).join("\n") + (records.length ? "\n" : "");
}

const csvCell = (v: unknown): string => {
  if (v === undefined || v === null) return "";
  const text = Array.isArray(v) ? v.map((x) => String(x).replace(/,/g, "%2C")).join(",") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Header row, then one row per item; lists comma-separated in one quoted cell, quotes doubled, booleans lowercase. */
export function toCsv(records: SiteOpenAIRecord[]): string {
  return [OPENAI_FIELDS.join(","), ...records.map((r) => OPENAI_FIELDS.map((k) => csvCell(r[k])).join(","))].join("\r\n") + "\r\n";
}

const TYPES = { jsonl: "application/jsonl; charset=utf-8", csv: "text/csv; charset=utf-8" } as const;

/**
 * The HTTP answer for /feeds/openai/products.{jsonl,csv}: 503 (retry later) when the portal is away or the feed came back
 * empty, so a reader keeps its last copy instead of dropping every product; 404 when switched off; otherwise the file
 * with an ETag (304 when unchanged), Last-Modified, and X-Feed-Status saying whether it is ready to submit.
 */
export function feedResponse(feed: SiteOpenAIFeedResponse | null, format: "jsonl" | "csv", req: Request): Response {
  const base = { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" };
  if (!feed || (feed.enabled && feed.records.length === 0)) {
    return new Response("The product feed is unavailable right now. Please try again later.", { status: 503, headers: { ...base, "Retry-After": "600" } });
  }
  if (!feed.enabled) return new Response("This product feed is switched off.", { status: 404, headers: base });
  const body = format === "jsonl" ? toJsonl(feed.records) : toCsv(feed.records);
  const etag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`;
  const headers: Record<string, string> = {
    "Content-Type": TYPES[format],
    "Cache-Control": "public, max-age=600",
    ETag: etag,
    "X-Robots-Tag": "noindex",
    // honest about the market: "development-only" until OpenAI confirms AE / AED for the account
    "X-Feed-Status": feed.ready ? "ready" : "development-only",
    "Content-Disposition": `inline; filename="products.${format}"`,
  };
  if (feed.updatedAt) headers["Last-Modified"] = new Date(feed.updatedAt).toUTCString();
  const match = req.headers.get("if-none-match");
  if (match && match.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) return new Response(null, { status: 304, headers });
  return new Response(req.method === "HEAD" ? null : body, { headers });
}
