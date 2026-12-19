# zeronixtech.com: competitor analysis and plan to rank first

**For:** the owner and whoever writes, publishes or does outreach for zeronixtech.com.
**Made:** 2026-11-11, from an audit of the live site, the competitors' live sites and Google/Bing results. The method follows the claude-seo skills (github.com/AgriciDaniel/claude-seo).
**Goes with:**
- `SEO-PLAN.md`: technical base, Search Console, AI search; phases 1–5, built 2026-11-04.
- `content/seo-research.md`: industry clusters.
- The SEO app in the portal (one project per website; zeronixtech.com is the first): keywords, rankings, competitor gap.

---

## 1. Where we stand

**Live:** 179 URLs (126 products, 12 industries, 8 services, 6 guides). Indexing has been on since 2026-11-04. Bing-based search engines still show none of our pages: the site is too new and has no links pointing to it.

**What we already do better than every competitor:**
- Buying guides by industry. Nobody else in the UAE has them.
- Answer-first guides with a named author and date: what Google's E-E-A-T rewards and what ChatGPT, Gemini and Perplexity quote.
- Prices shown with VAT included. LastBestPrice shows prices without VAT; Axhubs and Promise don't say which.
- Full structured data, plus llms.txt, IndexNow, real 404s and fast pages.

**Fixed in code on 2026-11-11** (section 4 has the details):

| Problem found | Fix |
|---|---|
| Product pages had about 70 words of their own text | "About this model" text and a product FAQ, written from our own data (specs, part number, industries, stock, delivery); 250+ words per product |
| Product search titles were about 135 characters | `{model} {part number} Price in UAE \| Zeronix Tech`, 60 characters at most |
| Meta description promised "local warranty" on every product, including US part numbers | Price, part number and specs only; warranty appears only where an editor entered it |
| "Laptops in Dubai / in Sharjah …" × 7 emirates, all linking to the same pages | Removed (doorway pattern); one honest "we deliver to the seven emirates" line |
| Category title "Business laptops for business in the UAE" | "Business laptops in the UAE: HP, Lenovo, Dell" |
| Filtered lists (`?brand=hp`) could be indexed | `noindex, follow` |
| Any `/compare/a-vs-b` pair could be indexed | Indexed only when a published guide picks both products |
| Product Offer schema had no shipping or returns | `shippingDetails` from Settings › Store; `hasMerchantReturnPolicy` once a return window is set |
| No Google Shopping presence | Merchant feed at `/feed/google.xml` |
| Sitemap: no pictures; hub dates were "now" on every request | Product and guide pictures; real last-change dates |
| No street address or opening hours on the site | Settings › Brand fields for address, hours and map link. They show in the footer and on Contact; the site becomes a `ComputerStore` in schema once filled |
| "Brands 4+" next to 8 brands | Counted from the published brands |
| The compare page claimed "Every model has a UAE part number and local warranty" | "We confirm the exact part number, keyboard and warranty on your quote" |

**Still open (needs the owner or the team):**
- Google Business Profile, reviews and directory listings (section 5).
- Imported products carry US part numbers (…FUS, #ABA). Fill each one's keyboard and warranty in Website › Products, or switch it to the Middle East part number. Don't claim "UAE warranty" where it isn't true.
- Gaming models (HP OMEN, Lenovo Legion and LOQ) sit under "Business laptops". Create a **Gaming** category (slug `gaming`) and move them.
- Fix the "512B SSD" typo in one product's data.
- Press **Categories › Fill empty pages** in production: the category buying advice and FAQ are written but not loaded there.

---

## 2. Competitors

| Site | What it is | Strengths in search | Weak spots we beat |
|---|---|---|---|
| **uae.microless.com** | Large consumer e-shop, every category | Huge catalogue; English, Arabic and Russian; reviews; model numbers in titles; delivery dates | No guides, no B2B, no industry advice |
| **Amazon.ae, Noon, Carrefour, Sharaf DG, Jumbo** | Marketplaces and retail chains | Own the head terms ("laptops UAE", "Lenovo ThinkPad price") through authority | Generic listings; nothing for a company buying 10–50 machines |
| **axhubs.com** | Bulk/wholesale e-shop (WooCommerce): laptops, desktops, AIO, printers, monitors, components, gaming and business lines | Clean category, brand and product URLs; specs in the URLs; "wholesale price" and bulk-discount messaging | No content; alt text "Home 1…40"; "Rated 0/5"; no currency or VAT label; no address; empty links |
| **irix.ae** | B2B distributor. **The benchmark for B2B search** | "IT hardware supplier in Dubai" in title and H1; city URLs; sector pages (hotels, schools…); buyer guides; FAQ; address and map; "since 2008"; 1,000+ products; BOQ upload | No reviews or case studies; URL typos |
| **lastbestprice.com** | B2B/B2C reseller (Royal Data Systems) | Part number + "Price in Dubai UAE" in every title; servers, UPS and networking depth; partner certificates | Keyword stuffing; prices without VAT; "price updates in progress" banner; duplicate titles |
| **promisestores.com / promisegulf.com** | Authorised HP/Dell/Lenovo/NVIDIA dealer | "Authorized dealer" in title; workstation and server depth; HP and Dell price-list blog posts rank | `-copy` slugs; duplicate products; no VAT label; no address |
| **costtocost.ae** | Broad IT supplier | "in Dubai" in URLs and alt text; vendor pages | Empty blog, broken links, two company names |
| **aldhahab.ae, acl.ae, hcom.ae** | Wholesale B2B, quote forms | Rank for "B2B IT hardware supplier Dubai" | No prices, little content |
| **arabgamers.ae, GCC Gamers** | Gaming PC shops | Blog posts answering buyer questions ("budget gaming PC UAE under 3000"); emirate names in copy | Gaming only |
| **ae.pricena.com, yellowpages-uae.com** | Price comparison, directory | Rank for "<model> price in Dubai" and "laptop supplier Dubai" | **Get listed on both** |

"Dubai Gamers" has no website that can be found; ArabGamers and GCC Gamers cover that audience.

**What it means:**
1. **Head terms** ("laptops UAE", "buy laptop Dubai") belong to marketplaces with years of authority. Don't chase them first.
2. **Model and part-number searches** are won with short titles that hold the part number. Ours now do; the more products we list, the more of these we win.
3. **B2B supplier searches** ("corporate laptop supplier Dubai", "IT hardware supplier UAE", "workstation supplier Dubai") have weak results: directories, IRIX and blog-spam profiles. Beat IRIX with a better B2B hub page, real reviews and our guides.
4. **Industry and question searches** have no UAE answer. This is our moat, and also what AI assistants quote.
5. **Gaming** is a separate audience (Microless, Axhubs, ArabGamers). Give it its own category so "business laptops" stays clean.

---

## 3. Which searches to target

DataForSEO fills in real UAE volumes and difficulty: SEO › Keywords › **Get volumes**.

| Tier | Intent | Examples | Page | Time to page one |
|---|---|---|---|---|
| A | Model / part number | "21V7006FUS price", "ThinkPad X1 Carbon Gen 14 price in UAE", "HP EliteBook 840 G11 Dubai" | Product pages | 2–8 weeks |
| B | B2B supplier | "corporate laptop supplier Dubai", "bulk laptops UAE", "IT hardware supplier UAE", "workstation supplier Dubai", "server supplier Dubai" | Home, categories, a new B2B hub guide | 2–4 months |
| C | Industry | "best laptops for real estate agents UAE", "laptops for architects Dubai", "computers for clinics Dubai" | /industries, /guides | 1–3 months |
| D | Questions (AI answers) | "is a laptop bought in Dubai covered by warranty abroad", "Arabic English keyboard laptop", "IT checklist new office Dubai" | Guides | 1–3 months |
| E | Comparison | "ThinkPad T14 vs EliteBook 840", "HP vs Lenovo business laptop" | Guides with picks (makes the compare page indexable) | 1–3 months |
| F | Brand / series | "Lenovo ThinkPad Dubai", "HP EliteBook UAE" | /brands | 3–6 months |
| G | Local | "computer shop Dubai", "IT supplier near me" | Google Business Profile + /contact | Needs GBP and reviews |

---

## 3b. Live-site check and fixes (2026-12-06)

A crawl of all 290 sitemap pages plus phone-speed measurements.

**Already in good shape:** every sitemap page answers 200, has its own canonical, one H1, a unique title and description, and alt text on images. Product pages carry full Product + Offer data (price with VAT, stock, shipping, 7-day returns). No layout shift (CLS 0).

**Fixed:**
- **Missing pages now answer 404, and moved pages a real 308.** Before, any address (even `/zz-nope`) answered "200 OK" with a not-found message, because the loading screens start the response before the page knows it does not exist; Search Console counts those as "soft 404s". The proxy (`src/proxy.ts`) now checks a list of published pages first (`src/lib/known-pages.ts`, loaded from the portal's sitemap data, refreshed every 5 minutes and once on a miss). If the list cannot be loaded, every page goes through as before.
- **Broken links:** 11 industry pages and one guide linked to 6 products that were never published. Five links were removed (the model name stays as text), and the EliteBook 840 G11 now points at the live product. The portal's post checklist now counts only *published* pages as valid link targets.
- **Empty pages kept out of search:** categories and brands with no products ("Models are being added": the five gaming categories, Microsoft) are now noindex and left out of the sitemap until they have products.
- **Titles:** the " · Zeronix Tech" ending is added only when the whole title fits in 60 characters (`fitTitle` in `src/lib/seo.ts`). This fixes 51 titles.
- **Share images:** products and posts with no picture now use the site's default share image.
- `/industries` got a short "How we match IT to your industry" section (it had under 100 words), and the `/gaming` and one service description now fit 160 characters.

**Still open:**
- **Move the gaming models** (Legion, LOQ, OMEN and others, now under Laptops) **into the gaming categories**, so those pages fill and come back into search. This is a catalogue decision.
- **Pictures:** 29 published products and 61 drafts have none. The supplier site blocks the server's IP but not the office connection, so fetch them from the office.
- **Server response time:** about 0.5 s before each page starts, because pages render on every visit (the Docker build cannot reach the portal, so nothing is prerendered). Home-page LCP on a slow phone is 3.3 s; other pages are 2.5–2.7 s. Prerendering at deploy time would cut this, but it is a build change and needs its own plan.
- **Off-site (owner):** Merchant Center review, Google Business Profile with hours and map, reviews, directory listings and links.

---

## 4. What was built (2026-11-11)

**Site (`website/`):**
- **Product copy:** `src/lib/product-copy.ts` builds the search title, meta description, "About this model" blocks and fallback FAQ. An editor's own summary, FAQ or SEO title always wins. A warranty or keyboard nobody entered is left out, never guessed. A US part number gets an honest note to confirm keyboard and warranty.
- **Product page:**
  - links to the guides that pick the product, the category and the brand;
  - Offer `shippingDetails`, and `hasMerchantReturnPolicy` once Settings › Store has a return window.
- **Category page:** new title; "Buying guides" and "by industry" links; `noindex` on filtered views.
- **Compare page:** `noindex` unless a guide picks the pair.
- **Sitemap:** pictures, and real last-change dates.
- **Merchant feed:** `/feed/google.xml` (`src/lib/merchant-feed.ts`). It lists products with a public price, a picture and stock; long ids are hashed to 50 characters.
- **Footer and Contact:**
  - the emirate keyword block is removed;
  - address, opening hours and map link show;
  - `ComputerStore`, `openingHours` and `hasMap` are added to the schema once filled.

**Portal:**
- **Settings › Brand:** opening hours and a Google Maps link. **Settings › Store:** return window (days).
- **The SEO app (2026-12-19):** what was Website › SEO is now its own app, with one project per website.
- **SEO › Settings › DataForSEO:** API login (stored encrypted) and one monthly budget in USD. Competitor domains are in SEO › Project settings.
- **SEO › Rankings, Keywords and Competitors:**
  - **Get volumes:** UAE monthly searches and difficulty for planned keywords.
  - **Check rankings now:** runs automatically every Monday after 06:00. It tracks Google UAE positions in the top 30 for priority 1–2 and live keywords, and shows the week-on-week move.
  - **Who ranks above us:** how often each site sits in the top ten.
  - **Competitor gap:** searches the competitors rank for in the UAE top 20 that we neither rank for nor plan. **Add** puts one in the plan as an idea.
  - Every call checks the monthly budget first and then adds its real cost; a budget of 0 switches everything off.
- **SEO › Backlinks (2026-12-19):** every page that links to the site, the linking sites, the words they use, our most linked pages, and links won and lost. Refreshed weekly (about USD 0.15). **Import file** adds an Ahrefs "Backlinks" or a Search Console "Latest links" export; a link found twice is listed once. Sites to contact are under **To contact**.
- **SEO › Look up a site (2026-12-19):** any website's estimated visits from Google, its best searches and pages, and its links. About USD 0.07, then free for a week; its links are another USD 0.08.
- **SEO › Keyword research (2026-12-19):** one search's monthly volume, difficulty, price per click, 12-month trend and page one, plus longer, related and question searches. Tick the good ones and **Add to plan**. About USD 0.08, then free for a week.
- **Countries (added 2026-11-29):** every keyword has a market (UAE, Saudi Arabia, Oman, Iraq, Kenya, Nigeria, Ethiopia, Uganda, Tanzania, Somalia, Ghana, Zimbabwe, Rwanda, Djibouti, DR Congo, Angola). Volumes and the Monday rank check use that country's Google. Keyword difficulty exists only for the UAE, Saudi Arabia, Kenya, Nigeria and Ghana. A CSV import may carry a `market` or `country` column. Sanctioned countries (Iran, Russia, Belarus, Syria, North Korea) are not in the list.
- **SEO › Keywords › Ideas:** **Find keywords** takes up to 20 seed terms and a country and returns Google Ads ideas with monthly searches, a 12-month trend, CPC and ads competition. "Buyer" marks searches with buy, price, wholesale, supplier, import and similar words. **Add** puts an idea in the plan in its own country; **Add N buyer searches** adds every buyer search shown.
- **SEO › Guide (2026-12-19):** what the SEO words mean, how to research with each screen, and how to be found on Google, Bing, AI assistants and other websites. Read this first.
- **Spending guard (2026-12-19):** a monthly budget and a daily limit (USD 2 to start), a price question before dear buttons, and the same question paid once. SEO › Settings › DataForSEO shows where the money went.
- **Free sources (2026-12-19):** SEO › AI answers shows how often Google's AI Overviews and AI Mode show our pages (from Search Console, daily) and the visits AI assistants send. With a free key in SEO › Settings › Bing: links Bing knows (weekly) and Bing's related searches in Keyword research.
- **SEO › Backlinks:** **Find link gap** reads who links to up to 8 competitors and to us, then lists sites that link to two or more competitors and not to us (spam score over 40 left out). The team marks each one New, Contacted, Listed or Skipped, with notes. A site that starts linking to us turns Listed by itself.
- **SEO › AI answers:** buyer questions (8 starters, editable) go to ChatGPT, Perplexity, Gemini and Claude with web search on the 1st of each month or on **Ask AI now**. Each answer is marked Cited (links to zeronixtech.com), Named (mentions Zeronix) or Not named, and "Sites AI relies on" lists the sites the answers cite: the places to get listed.
- **Code:** `src/lib/website/dataforseo-core.ts` and `dataforseo-extra.ts` (pure, tested), `dataforseo.ts` and `dataforseo-tools.ts`. Tables `site_keyword_ranks` (site migration 0005), plus `site_keyword_ideas`, `site_link_prospects`, `site_ai_prompts` and `site_ai_checks` and `site_keywords.market` (site migration 0007).
- **Tests:** `tests/website-seo.test.ts`.

---

## 5. Owner steps, in order

1. **Google Business Profile** for Zeronix Tech:
   - the real office address;
   - primary category "Computer store"; also "Computer wholesaler" and "IT services";
   - website zeronixtech.com, hours, photos, one post a week.
   - Then **Bing Places** (import from Google) and **Apple Business Connect**.
2. **Website › Settings › Brand:**
   - street address exactly as on the Business Profile;
   - opening hours as `Mo-Sa 09:00-19:00`;
   - the Business Profile's map link;
   - add the profile link to Company profiles.
3. **Reviews:** after every delivered order, send the Google review link. Aim for 10+ reviews at 4.5+ within 90 days. Never filter who gets asked.
4. **Settings › Store:** return window in days, matching the Delivery and warranty page.
5. **Production buttons:** Categories › Fill empty pages.
6. **Catalogue cleanup:**
   - add keyboard and warranty on US-part-number products, starting with the top 30;
   - create the Gaming category and move gaming models into it;
   - fix the "512B" typo.
7. **Google Merchant Center** (merchants.google.com):
   - verify zeronixtech.com;
   - shipping: UAE, the same fee as Settings › Store;
   - returns policy;
   - Products › Feeds › add `https://zeronixtech.com/feed/google.xml`, scheduled daily;
   - turn on free listings.
8. **DataForSEO:**
   - make an account and add credit (pay as you go);
   - SEO › Settings › DataForSEO: API login, password and budget (start at USD 10);
   - SEO › Keywords: Get volumes; Rankings: Check rankings now; Competitors: Competitor gap.
9. **Links that cost nothing:**
   - **zeronix.ae:** link to zeronixtech.com from the header or footer and from relevant pages. This is the strongest link we own.
   - **Listings:** Yellow Pages UAE, Connect.ae, Pricena merchant listing, Dubai Chamber directory, ensun, bizaar.
   - **Profiles:** LinkedIn company page.
   - **Brand partner locators:** Lenovo, HP and Dell, only where Zeronix is a registered partner.
10. **Search Console and Bing Webmaster:** check both show the sitemap; request indexing for the home page, categories, industries and guides (about 10 a day).
11. **Optional:** install claude-seo locally with its DataForSEO extension (location UAE) for a monthly `/seo audit`, `/seo drift compare` and `/seo geo`.

---

## 6. 90 days

| Weeks | Site (Claude) | Content (team) | Off-site (owner) |
|---|---|---|---|
| 1–2 | Done 2026-11-11 (section 4) | Fill category pages; keyboard and warranty on the top 30 products | GBP, Bing Places, Merchant Center, zeronix.ae links |
| 3–4 | Act on the first ranking and gap data | Pillar guide "Business laptops in the UAE: 2026 buying guide for companies" (written 2026-11-01). Written 2026-11-20, ready to upload (`content/posts/` and `content/upload/*.zip`, no cover pictures yet): "Corporate laptop supplier in Dubai: 12 questions to ask", "IT equipment for new office setup in Dubai: checklist", "Laptop warranty in the UAE: Middle East vs international", "Arabic keyboard laptops in the UAE: what to check"; and the next batch: "Laptops for engineers in the UAE", "Laptops for schools in the UAE", "Desktop vs laptop for office in the UAE" | Yellow Pages, Connect.ae, Pricena, LinkedIn |
| 5–8 | Rewrite titles of pages Google shows but nobody clicks (SEO › Opportunities) | One guide and one comparison a week: warranty explained, Arabic/English keyboards, new-office IT checklist, workstations for engineering, servers for SMEs | Reviews after every order; two partner or guest mentions |
| 9–12 | Only if the data shows demand: Abu Dhabi and Sharjah pages with genuinely local content; Arabic for the top 3 categories | "UAE business laptop price index", monthly from our own prices: original data that journalists and AI assistants cite | Pitch the index to Gulf News, Khaleej Times, tbreak and gdgtme; short YouTube videos for each guide |

**Writing workflow for every guide** (claude-seo):
1. `/seo cluster` → `/seo content-brief`.
2. Write it answer-first: the first 40–60 words answer the question.
3. Add a comparison table, an FAQ, picks and a byline.
4. Run `/seo geo` and `/seo schema` on the draft.
5. Upload the .md in Website › Content and publish (IndexNow pings automatically).
6. Request indexing in Search Console.

**Measure monthly:**
- Indexed pages: 179 → 400+.
- Keywords on page one (Rankings tab).
- Organic clicks and quote requests from search (Overview).
- Google reviews: 10+.
- AI visibility: ask ChatGPT, Gemini, Claude, Perplexity and Copilot the same 10 questions and note whether we are named (SEO-PLAN.md phase 5).

**Realistic timing:**
- Model, industry and question searches: page one in 1–3 months.
- B2B supplier searches: 2–4 months.
- "Laptops UAE" and other head terms: 12+ months and real authority (links, reviews, brand searches).

---

## 7. claude-seo methods and where each one stands

| Method | Status | Next |
|---|---|---|
| technical, sitemap, images | Done (robots, canonical, 404s, image sitemap, real dates) | Monthly `/seo technical` |
| schema | Organization/OnlineStore (+ComputerStore when hours or map are set), WebSite, Product+Offer (shipping, returns), FAQ, Breadcrumb, Article, Person, ItemList | Real reviews → `aggregateRating` (never invented) |
| ecommerce | Product schema has every field claude-seo asks for except reviews (part number, offer, shipping, returns once set) | Merchant Center, reviews |
| content / E-E-A-T | Bylines, dates, answer-first guides; product copy generated from data | Owner-written summaries for the top 20 sellers |
| geo, agentic | llms.txt, llms-full.txt, AI crawlers allowed; Markdown copies, MCP server, agent skill, API catalog, WebMCP (2026-11-19, see `SEO-AGENTIC.md`) | Monthly AI-visibility check; isitagentready.com score |
| local, maps | Settings fields and schema ready | GBP, reviews, citations (owner) |
| backlinks | None yet | zeronix.ae links, directories, price-index PR |
| cluster, content-brief, flow, sxo | SEO › Keywords | Volumes from DataForSEO |
| dataforseo | Built (Rankings tab) | Owner connects an account |
| programmatic | Industries; curated compare pages | Series hubs (ThinkPad, EliteBook) when the catalogue is larger |
| competitor-pages | Compare pages | Guide: "Buying for a company: Zeronix vs Amazon/Noon" |
| hreflang | English only | Arabic when volumes justify it |
| drift | None | Monthly `/seo drift compare` (local claude-seo) |
| google (GSC, GA4) | Daily Search Console import; GA4 on | Merchant Center |

---

## 8. Audit, 8 December 2026

Sources: the Website app's data as copied from production on 6 December (Search Console 2 November to 3 December), and a crawl of all 403 public pages. Nothing here was read from the production server itself.

**The site itself is in good shape.** All 403 pages answer 200. No missing or copied titles or descriptions, no title over 60 characters, one H1 each, canonicals and alt texts in place. Median response 0.4 s. Nine pages have under 250 words (`/products` and some brand pages).

**What holds it back**
- 9 clicks from 3,171 impressions. Views grow each week (6, 194, 333, 901, 1,737).
- About 79% of the impressions are "AV product + emirate" searches: nearly all desktop, average position 39, one click, 0 monthly searches for the ones in the plan. Probably rank-checking tools. Do not write more of these pages.
- The clicks that did come were mostly part numbers and models (4), GTA 6 (2) and the brand (2). Exact-model product pages work.
- 15 published categories had no products (networking, servers, software, video conferencing, gaming laptops and others), so they are kept out of Google.
- 49 searches have several of our own pages competing.
- 340 of the 403 pages do not appear in the stored search data. That does not prove they are missing from Google; SEO › Searches › In Google? answers it.

**What was wrong in the tools**
- Every ranking check had stored the results as "google.com", so our position was never found. Google wraps its links since November 2026. Checks now use DataForSEO's standard queue, which resolves them, at about half the price.
- All 64 AI-answer checks failed with "Payment Required".

**The SEO app (until 2026-12-19: Website › SEO) has** Overview (what to do next), Searches (with In Google?), Opportunities, Rankings, Competitors, Site check (pages, phone speed, Google Business Profile), Clusters, Calendar, Keyword ideas, Backlinks, Look up a site, Keyword research, AI answers. Every list has paging.

**Next, in order**
1. Set the DataForSEO monthly budget (USD 10), then press Check rankings now, Crawl the site and Ask AI now.
2. Put products in the empty categories, networking first (the export plan needs it), or unpublish them.
3. Keep adding exact-model products with part numbers.
4. Links and reviews: partner listings, UAE directories, 10 or more Google reviews.
5. One main page per video-conferencing search; link the others to it.

## 9. Site check and content plan, 9 December 2026

Source: Website › SEO on production, read 9 December.

**Fixed in code (commit b8fc691, not yet deployed)**
- Pictures with no useful alt text: gallery thumbnails, buy box, category menu, "Shop the range" cards, sister-brand logos.
- Page 2, 3 and later of categories, blog, guides and topic pages repeated page 1's description. They now start "Page N:".
- "A vs B" and "B vs A" were two addresses for one comparison. Both now point to one canonical address, and product pages link to it.
- Compare titles over 60 characters are cut at a word. Short page titles (Contact, Cookies, short CMS pages) are filled out.
- robots.txt keeps crawlers off pre-filled quote forms (`/quote?`), wholesale filters and guide industry filters.
- Phone speed: the 5.3 s blocking time on /products/laptops did not repeat (0.24–0.38 s in five runs). Pages are about 60–80 KB compressed. No change needed.

**Not code: owner steps**
1. 13 published categories are empty: servers, the video-conferencing kinds, gaming. "enterprise rack server" already sits at position 6.3, so put products in **Servers** first.
2. 130 pages are not known to Google. Use Search Console › URL inspection › Request indexing on the top 20 product and category pages. The new internal links will do the rest.
3. Backlink spam score is 62. Do not buy links. Get partner listings (Lenovo, HP, Dell partner locators) and UAE directories instead.
4. The Google Business Profile check has never run. Press it in SEO › Site check.
5. AI answers named us in 2 of 7 ChatGPT checks. The ChatGPT product feed (docs/feeds/CHATGPT-PRODUCT-FEED.md, still off) and the guides below help here.
6. Rankings need one live run after the parser fix (Check rankings now, or wait for Monday).

**Content plan: next 6 weeks, in order**

Rule: write where we already rank 4–10 or where a buyer is close to ordering. No more "AV product + emirate" pages.

| # | Page | Search it targets | Why now | Kind |
|---|---|---|---|---|
| 1 | Servers category + 6–10 real rack and tower servers | enterprise rack server, dell poweredge uae, hp proliant dubai | Position 6.3 with an empty category | Products |
| 2 | Refresh **server-for-small-business-uae** | small business server uae | Link it to the filled category; add a "tower vs rack vs NAS" table and prices in AED | Refresh |
| 3 | New: **Mobile workstation laptops in the UAE** | workstation laptop uae, mobile workstation dubai | The workstation cluster sits at 4.7–5.2 with no one page for it | New guide |
| 4 | Refresh **laptops-for-engineers-uae** and **laptops-workstations-for-architects-uae** | laptop for autocad / revit / solidworks uae | Same cluster. Name the ISV certifications and link both to page 3 | Refresh |
| 5 | Make **/quote** answer "business laptop quote" (H1, short text, what we need from you, reply time) | business laptop quote, laptop quotation dubai | Position 8, closest search to a sale | Page copy |
| 6 | HP model pages: full spec table, part numbers, "compare with" link | HP EliteBook / ProBook model searches | Model pages sit around 7.5; exact-model pages bring the clicks we get | Product copy |
| 7 | New: **Laptop wholesale in the UAE: MOQ, pricing, export** | laptop wholesale uae, laptops in bulk dubai | 99 keyword ideas in this group. Link from /wholesale and buying-laptops-in-bulk-uae | New guide |
| 8 | Refresh **laptops-for-schools-uae** | school laptops uae, chromebook vs windows school | Term starts in January | Refresh |
| 9 | One main video-conferencing page; link the emirate pages to it | video conferencing system uae | Stops our own pages competing (49 searches affected) | Merge |

Each new or refreshed page: one H1 matching the search, a takeaways box, prices in AED with VAT stated, three or more links to real products, and a link to /quote.

The 25 keywords in `content/keywords.csv` stay as planned. Add rows for pages 3, 5 and 7 above when they are written.
