import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The browser picture helper (browser-helper/, Website › Products › Picture helper): rules without a database, so they
 * can be tested. The helper runs in the owner's own browser on the shop's product page they opened; it sends that page's
 * first pictures here. The server itself never reads the shop (it is refused: picture-queue.ts).
 */

/** The only shop the helper sends from (pages and pictures). */
export const HELPER_SHOP_HOST = "uae.microless.com";
export const HELPER_MAX_FILES = 4;
export const HELPER_KEY_PREFIX = "zph_";

/** A new helper key, shown once; only its hash is kept. */
export function newHelperKey(): string {
  return HELPER_KEY_PREFIX + randomBytes(32).toString("base64url");
}

export function hashHelperKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** The user whose stored hash matches the key, compared in constant time; null when none does. */
export function userForKeyHash(stored: Record<string, { hash: string }>, key: string): number | null {
  if (!key.startsWith(HELPER_KEY_PREFIX) || key.length > 200) return null;
  const want = Buffer.from(hashHelperKey(key), "hex");
  for (const [id, row] of Object.entries(stored)) {
    const have = Buffer.from(String(row?.hash ?? ""), "hex");
    if (have.length === want.length && timingSafeEqual(have, want) && Number.isInteger(Number(id))) return Number(id);
  }
  return null;
}

/** The product page address in one form: https, no query or fragment, one trailing slash. Null when not the shop's product page. */
export function shopPageUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== HELPER_SHOP_HOST || !u.pathname.startsWith("/product/")) return null;
  return `https://${u.hostname}${u.pathname.replace(/\/+$/, "")}/`;
}

/** "HP Laser 108a Printer, … | 4ZB79A Buy, Best Price in UAE" → "4ZB79A"; "" when the title has none. */
export function mpnFromPageTitle(title: string): string {
  const bar = title.lastIndexOf("|");
  if (bar < 0) return "";
  const word = title.slice(bar + 1).trim().split(/\s+/)[0] ?? "";
  const mpn = word.split("/")[0].replace(/[,;]+$/, "");
  return /^[A-Za-z0-9][A-Za-z0-9#.-]{3,40}$/.test(mpn) ? mpn : "";
}
