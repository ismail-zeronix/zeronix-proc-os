# ChatGPT product feed (OpenAI commerce, organic search only)

Built 2026-12-09 on `dev`. Not deployed. Not submitted to OpenAI.

**Status: development only.** OpenAI's product feed does not list the UAE or AED. The feed can be built, checked and downloaded. It should not be submitted until OpenAI confirms AE / AED for the Zeronix account (section 6).

## 1. What exists now (audit)

| Area | What is there | File |
| --- | --- | --- |
| Framework | Two Next.js 16 apps. The portal (ZeronixOS) holds the data and the admin. The website (zeronixtech.com) reads the portal over `/api/site/*` with a site key, and caches answers with tags. | `src/`, `website/src/` |
| Product data | `site_products` in the website DB (Drizzle): `id` (serial, permanent), `slug`, `name`, `mpn`, `summary`, `highlights[]`, `specs` (jsonb, keys follow the category template), `images` (jsonb, `/media/{fileId}`), `price_mode` (`public` / `on_request` / `hidden`), `list_price` (incl. 5% VAT), `currency` (all AED), `availability` (hand-set: `in_stock` / `ships_soon` / `on_order`), `uae_available`, `status`. | `src/db/site-schema.ts` |
| Variants | Table `site_product_variants` exists but is empty, and the site has no variant picker. | same |
| GTIN, sale price | No GTIN column. No sale price or promotion fields. | none |
| Brands, categories | `site_brands`, `site_categories` (with spec template). Published products: laptops 67, desktops 89, accessories 11, monitors 2, workstations 1 (local copy of prod, 2026-12-06). | |
| Pictures | Own media library, served at `/media/{id}` on the site. All 160 main pictures in the feed are JPEG. | `website/src/app/media/[id]/route.ts` |
| Google feed | Portal builds items (`buildMerchantFeed`), site writes RSS XML at `/feed/google.xml`. Answers 503 if the portal is away, so Google keeps its last copy. Settings in Website › Settings › Google Merchant Center. | `src/lib/website/merchant-core.ts`, `merchant.ts`, `website/src/lib/merchant-feed.ts` |
| Caching and refresh | Site caches portal answers for 10 minutes with tags. A product change refreshes the `catalog` tag at once. A failed background refresh keeps the last good copy. | `website/src/lib/api.ts` |
| Product page SEO | Server-rendered. Product + Offer JSON-LD (price, AED, VAT included, availability, shipping, return policy), BreadcrumbList, canonical, sitemap. `OAI-SearchBot` and `ChatGPT-User` are allowed in robots.txt. | `website/src/app/products/[category]/[slug]/page.tsx`, `robots.txt/route.ts` |
| Jobs | One process runs web and worker. Slow downloads go through `export_jobs` and `ExportButton`. | `worker/`, `src/components/export-button.tsx` |

## 2. How it works

```
site_products (one source)
  └─ merchantRows()                      src/lib/website/merchant.ts  (shared with Google)
       ├─ buildMerchantFeed()  → /feed/google.xml                (unchanged)
       └─ buildOpenAIFeed()    → eligibility → mapping → validateRecord()
             src/lib/website/openai-feed-core.ts (pure, tested)
             src/lib/website/openai-feed.ts      (settings, DB, check, run log)
             └─ /api/site/openai-feed (site key)
                  └─ website: /feeds/openai/products.jsonl and .csv
                     (tagged cache, ETag/304, Last-Modified, 503 never empty)
```

- **No new tables and no migration.** Settings live in `site_settings` under `openai_feed`. The last check and a log of the last 20 runs live under `openai_feed_check`.
- **No job queue.** The site's tagged cache is the snapshot. It refreshes within 10 minutes, at once after a product change (`catalog` tag), and at once on Save or Validate (`openai-feed` tag). If the portal is down, the site keeps serving the last good copy. With no copy at all, it answers 503, never an empty feed. A feed with zero rows also answers 503.
- **No web requests.** Pictures are checked from our own media library (type in the DB, then the file itself on Validate). There is no URL fetching, so there is no SSRF risk.
- **Public data only.** Rows hold only what the product page already shows. No supplier, cost, margin, stock count or customer data. Unpublished products, products in unpublished categories and archived products are never read.

## 3. Field mapping

| OpenAI field | Source | Rule |
| --- | --- | --- |
| `item_id` | `site_products.id` | `ZX-{id}`. Permanent: does not change with slug, name, price or stock. |
| `title` | `name`, `brand`, `specs`, `mpn` | Brand added in front when missing. Then the category template's spec values the name does not already say: laptops processor, memory, storage, display, OS, then part number. Desktops processor, memory, storage, form factor, OS. Workstations processor, memory, storage, graphics. Servers form factor, processor, memory, storage. Networking device type, ports, speed, PoE. Monitors display, resolution, panel, refresh rate. Ranged values ("8 or 16 GB depending on…", "Up to…", "i5 / i7") and "No OS" are never used. 150 characters at most, cut at a whole word. With nothing safe to add, the name is used as is. |
| `description` | `summary`, `highlights`, `specs` | Same text as the Google feed (`feedDescription`): HTML and Markdown removed, spec lines with template labels, 5,000 characters at most. Unicode and Arabic kept. |
| `url` | site address + `/products/{category}/{slug}` | Same as the canonical. |
| `brand` | `site_brands.name` | Products without a brand are left out. Never "Zeronix Tech". |
| `seller_name` / `seller_url` | settings | "Zeronix Tech" / `https://zeronixtech.com`. |
| `image_url`, `additional_image_urls` | `images` | `/media/{id}`, absolute. Up to 10 more. The main picture must be JPEG or PNG. |
| `price` | `list_price` | `"6459.00 AED"`, the VAT-inclusive price the page shows. |
| `sale_price` | none | Never sent: there are no sale prices in the catalogue. |
| `availability` | `availability` label | `in_stock` → `in_stock`. If the label was not saved within *N* days (default 60) → `unknown`, or left out (setting). `ships_soon` → `backorder` (or left out). `on_order` → left out by default (or `backorder`). |
| `target_countries` / `store_country` | settings | `["AE"]` / `AE`. The real location, never changed to pass a market check. |
| `condition` | fixed | `new`. |
| `product_category` | Google category (Merchant settings, or the built-in guess) + site category | e.g. `Electronics > Computers > Laptops > Business laptops`. |
| `mpn` | `mpn` | Exact: punctuation, case and `#ABV` kept. |
| `gtin` | `specs.gtin` / `ean` / `upc` / `barcode` | Only if 8/12/13/14 digits with a valid check digit. Invalid ones are dropped with a warning. None exist today. |
| `color` | `specs.colour` | Same rules as the Google feed. |
| `weight` / `item_weight_unit` | `specs.weight` | Only an exact value such as "1.23 kg". "Starting at…" is skipped. |
| `shipping_price` | Store › delivery charges | The most one item costs anywhere in the UAE, as the Google feed sends. Left out if no rules are set (unknown is not free). |
| `accepts_returns`, `return_deadline_in_days`, `return_policy` | Store › return days | `true`, `7`, `/returns`. Left out if return days is 0. |
| `is_eligible_search` | settings | `true` by default. |
| `is_ads_eligible` | fixed | Always `false`. Not a setting. |
| `is_eligible_checkout` | fixed | Always `false`. Not a setting. |
| `group_id`, `listing_has_variations`, `variant_dict` | none | Not sent: the site has no selectable variants. |

### Left out, with a code (shown in the admin page and the check report)

`LEFT_OUT` (by slug, part number or category), `NOT_SOLD_IN_UAE`, `PRICE_ON_REQUEST`, `NO_PRICE`, `CURRENCY_MISMATCH`, `NO_BRAND`, `NO_PICTURE`, `PICTURE_MISSING`, `PICTURE_TYPE`, `SHIPS_SOON_LEFT_OUT`, `ON_ORDER_LEFT_OUT`, `STOCK_STALE`, `INVALID_RECORD` (failed the final schema check), `DUPLICATE_ID`.

Warnings (product still sent): `STOCK_UNCONFIRMED`, `NO_IDENTIFIER`, `BAD_GTIN`, `DUPLICATE_MPN`, `SHORT_DESCRIPTION`, `TITLE_CUT`, `ONE_PICTURE`, `PICTURE_UNREADABLE`.

Products left out of the feed stay on the website, in the sitemap and in the Google feed.

## 4. Admin

Website › Settings › **ChatGPT product feed** (`/website/settings/openai`, admins edit):

- A market banner ("Development only" and why), and the flags: organic search on, ads off, checkout off.
- Public feed on/off (off by default), both feed addresses with Copy, and a link to the Google feed settings.
- **Validate and refresh**: refreshes the site's copy, rebuilds, opens every main picture file, and saves the result and a run log entry. A failed run is logged and the previous result is kept.
- **Preview** (first 5 rows, exactly as in the file), **JSONL**, **CSV**, **Check report** (CSV: product id, item id, product, channel, code, severity, message, suggested fix, checked at). Downloads go through the background download queue.
- Ten counts: published, in the feed, left out, data errors, no part number or barcode, no public price, no picture, stock unknown, feed size, last good check.
- Left-out and to-improve lists, grouped by code, with each product linking to its edit page. Check log.
- Settings: seller name, store country, sells-to countries, currency, "OpenAI has confirmed…", search on, ships-soon and on-order handling, in-stock trust days, left-out list.

## 5. Results on real data (local copy of production, 2026-12-06)

- 170 published products. **160 in the feed**, the same 160 as the Google feed. 0 rows fail the schema check. Builds in 13 ms. JSONL 182 KB, CSV 120 KB.
- Left out: 4 price on request (model-family pages with ranged specs), 6 without a picture.
- Warnings: 20 short descriptions, 2 with one picture.
- 77 titles gained verified attributes, e.g. `Lenovo ThinkPad E14 Gen 7, Core Ultra 5 226V, 16GB RAM, 512GB SSD` → `…, 14" WUXGA IPS 60Hz, 21U2009MIG`. Longest title 136 characters.
- All 160 products have a part number. None have a GTIN, weight or sale price.
- All 160 are labelled in stock, and every label was saved within the last 60 days, so all go as `in_stock`. That only reflects how the labels were set by hand (section 7).
- Feed row vs product page, checked on 4 products: price, currency, availability, part number and brand all match, and so do the breadcrumb and canonical path.
- Sample files: `docs/feeds/sample-products.jsonl` and `sample-products.csv` (the same bytes the dev site served).

## 6. Markets and currency (as of 2026-12-09)

From OpenAI's Stable "Product feed schema" page and the "Submit product feeds" guide:

- "The standard OpenAI-format upload currently targets the US." Standard uploads are read as `["US"]` / `US` whatever the row says.
- `target_countries` "currently represents US, CA, and MX". Other markets are possible only "after OpenAI confirms the integration and its allowed countries and currencies".
- The UAE, `AE` and `AED` are not mentioned anywhere.
- Delivery: manual upload, a hosted HTTPS URL, or SFTP, set up in ChatGPT Business Hub after identity verification. Full snapshots. No compression is documented, so none is offered.
- Checkout needs a separately enabled integration. Ads eligibility is separate from search.

**Result: AE / AED is not a supported market today.** The admin page shows "Development only", the feed answers with `X-Feed-Status: development-only`, and nothing presents the feed as production-ready. The rows keep `AE` and AED. They are never changed to US or USD.

The page becomes "Ready" only when an admin ticks "OpenAI has confirmed AE / AED for our account". Tick it only after Business Hub accepts the UAE and AED.

## 7. Open points for the owner

1. **Stock labels.** Availability is a label set by hand, and it defaults to "in stock". The feed only distrusts labels not saved for 60 days, and a save of any field counts. If supplier stock should drive the label, that is a separate change to the product editor.
2. **Category name.** The `laptops` category is named "Business laptops" on the site, so gaming laptops (OMEN, Legion, LOQ) go out under `… > Laptops > Business laptops`. Renaming the site category (or splitting gaming laptops) fixes both the site and the feed.
3. **GTINs.** If supplier data carries EANs, add them as an `ean` spec value on the product. The feed checks them and sends them.
4. **20 short descriptions and 6 products without pictures** are listed on the settings page.

## 8. Submitting (only after OpenAI confirms the market)

1. Go to ChatGPT Business Hub (https://chatgpt.com/business-hub/) and claim Zeronix Technology LLC.
2. In the product section, verify identity.
3. Choose the countries and currencies you sell in. If the UAE / AED is not offered, stop: the feed stays development only.
4. In the portal, check Website › Settings › ChatGPT product feed: Validate and refresh, fix errors, then tick "OpenAI has confirmed AE / AED", turn the public feed on, and Save.
5. In Business Hub, pick **hosted URL** and enter `https://zeronixtech.com/feeds/openai/products.jsonl`. Or upload the JSONL download by hand.
6. Review the upload errors in Business Hub. Do not enable ads or checkout there. The feed always sends `is_ads_eligible: false` and `is_eligible_checkout: false`.

## 9. Tests

`tests/website-openai-feed.test.ts`, 35 tests. They cover mapping, permanent ids, VAT price format, missing and zero prices, no sale price, stock mapping and stale labels, the no-variants rule, GTIN check digits and leading zeros, part-number punctuation, duplicate part numbers, title templates and ranged specs, the 150-character cut, HTML stripping with Arabic text, category paths, weight, record validation (flags, money, links, country codes), market status, JSONL and CSV escaping, the website writers matching the portal's, the check report, 503/404/304 answers, and that the Google feed is unchanged by the shared rows.

Run: `npx vitest run tests/website-openai-feed.test.ts tests/website-merchant.test.ts`
