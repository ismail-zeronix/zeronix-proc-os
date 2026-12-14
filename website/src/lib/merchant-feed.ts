import type { SiteMerchantItem } from "./contract";

/**
 * Google Merchant Center product feed (RSS 2.0 with the g: namespace) for free listings and Shopping ads. The portal
 * chooses the products and fills in every field (src/lib/website/merchant-core.ts, Website › Settings › Google Merchant
 * Center); this only writes the XML with the site's own address. Pure, so tests/website-seo.test.ts can check it.
 */

const ENTITIES: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" };
// characters XML 1.0 does not allow (control codes pasted in with specs) are dropped
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[<>&"']/g, (c) => ENTITIES[c]);

const tag = (k: string, v: string | number) => (v === "" ? "" : `<g:${k}>${esc(String(v))}</g:${k}>`);

function itemXml(p: SiteMerchantItem, url: string): string {
  const ship = p.shipping;
  return [
    "<item>",
    tag("id", p.id),
    tag("title", p.title),
    tag("description", p.description),
    tag("link", `${url}${p.link}`),
    tag("image_link", `${url}${p.imageLink}`),
    ...p.additionalImageLinks.map((src) => tag("additional_image_link", `${url}${src}`)),
    tag("availability", p.availability),
    tag("availability_date", p.availabilityDate),
    tag("price", `${p.price} ${p.currency}`),
    // a running sale set in the portal; the date range ends it in Google when it ends on the site
    p.salePrice ? tag("sale_price", `${p.salePrice} ${p.currency}`) : "",
    tag("sale_price_effective_date", p.salePrice ? (p.salePriceEffectiveDate ?? "") : ""),
    tag("condition", "new"),
    tag("brand", p.brand),
    tag("gtin", p.gtin ?? ""),
    tag("mpn", p.mpn),
    // brand + part number (or a GTIN) identify the item; without them say so
    p.identifierExists ? "" : tag("identifier_exists", "no"),
    tag("product_type", p.productType),
    tag("google_product_category", p.googleProductCategory),
    tag("color", p.color),
    ship
      ? `<g:shipping>${tag("country", ship.country)}${tag("price", `${ship.price} ${p.currency}`)}${tag("min_handling_time", ship.minHandlingDays)}${tag("max_handling_time", ship.maxHandlingDays)}${tag("min_transit_time", ship.minTransitDays)}${tag("max_transit_time", ship.maxTransitDays)}</g:shipping>`
      : "",
    "</item>",
  ].join("");
}

export function merchantFeed(items: SiteMerchantItem[], site: { url: string; name: string; tagline: string }): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${esc(site.name)}</title><link>${site.url}</link><description>${esc(site.tagline)}</description>\n${items.map((p) => itemXml(p, site.url)).join("\n")}\n</channel></rss>`;
}
