# Zeronix Portal

A small company portal. The home screen (`/`) shows one tile per app; each app has its own sidebar. Plan: [PLATFORM-PLAN.md](PLATFORM-PLAN.md), progress: [TASKS.md](TASKS.md).

## Apps and access

Apps are listed in `src/lib/apps.ts` (add an app = one row there + a folder under `src/app/(app)/`). Roles are `admin` and `sales`: admins see every app; for a sales user an admin can pick the apps on **Admin > Users > Apps**, or leave "Use role defaults". Access is checked on the server for pages, server actions and API routes (`requireApp` / `assertApp` / `hasApp` in `src/lib/auth/session.ts`), against the database, so changes and deactivation apply immediately.

## Sales

**Sales** (`/sales`) tracks every opportunity as one *deal*; a lead is just a deal at stage **New enquiry**. Stages: New enquiry, Contacted, Requirement confirmed, Sourcing, Quote sent, Negotiation, Won, Lost (Lost asks for a reason). Everyone with the Sales app sees all companies, contacts and deals; "My deals" is the default filter. Values are in AED.

- **Overview** (`/sales`): charts and numbers for the team or just you, over 30 days, 90 days or 12 months.
- **Pipeline** (`/sales/pipeline`): a dense list by default, or a board by stage (icon toggle). "+" on a board column adds a deal at that stage. A deal can have several people; their avatars are stacked, and clicking them changes the team. The stage menu moves a deal and writes it to the timeline.
- **New enquiry**: one screen creates (or reuses) the company, the person, the deal and a follow-up task for today. A company with the same name (ignoring LLC, spaces, punctuation) is never added twice.
- **Deal page**: what they asked for, the **genuine-lead checklist** (need, authority, budget, timing, three ways to verify the company, and a warning flag) that gives a Hot / Warm / Cold label, a timeline for calls, WhatsApp, emails, meetings and notes, and follow-up tasks (they also show in Tasks and on Home). Logging a call or message on a brand-new enquiry moves it to Contacted.
- **Quote tab** on a deal: the lines the customer wants, each with our cost, a margin and the selling price (AED, before VAT). **Find price** searches the Procurement price lists and adds the chosen supplier offer as a line (cost converted to AED, price = cost plus the default margin; needs the Procurement app). Lines can also be typed by hand. **Make quote** copies the lines into a numbered quote (`ZQ-2026-0001`, the number restarts every year) with VAT, a valid-until date and terms; later edits to the deal never change a quote already made.
- **Quotes** (`/sales/quotes`): all quotes with a status filter. A quote page shows the document exactly as the customer sees it (logo and details from Admin → branding; no cost or margin on it), the profit inside the company only, a status menu (Draft, Sent, Accepted, Rejected; a sent quote past its date shows as Expired), **Print / PDF** (a clean page), **Copy as WhatsApp text** and **Email**. Marking a quote **Sent** moves the deal to Quote sent; **Accepted** marks the deal Won at the quoted amount; **Rejected** leaves the deal where it is so you choose between negotiating and Lost. Admin → Settings → Quotes sets the default margin, validity, VAT and terms; our TRN is under Settings → Documents.
- **Write email** on a contact or deal opens Mail pre-filled; the sent email is logged on the deal.
- **Home** shows this week's sales numbers, the pipeline by stage and deals with no activity for 3 days. Ctrl K finds companies, people, deals and quote numbers.
- Rules live in `src/lib/sales.ts` (stages, sources, checklist, label); data queries in `src/lib/sales-data.ts`; changes in `src/app/(app)/sales/actions.ts` (deals) and `quote-actions.ts` (lines and quotes); quote rules (numbers, totals, WhatsApp text) in `src/lib/quotation.ts`.

UI rules for every screen are in [UI-GUIDELINES.md](UI-GUIDELINES.md).

## Orders, invoices and payments

Quote → **sales order** → **delivery note** → **tax invoice** → **payments**. One order per quote, one delivery and one invoice per order. The team guide is in Knowledge → Using the portal.

- **Convert to order** on a quote (Sales): customer PO number and date, credit terms (cash, 7, 15, 30, 45, 60 days), delivery address. The quote becomes Accepted and the deal Won; the lines are copied (`ZSO-2026-0001`). The order page has a proforma invoice, **Mark delivered** (gives `ZDN-2026-0001` and a delivery note with signature boxes), the customer PO and signed delivery note under Files, and Cancel (only before an invoice; the deal goes back to Negotiation).
- **Accounts** app (`/accounts`, admins plus anyone given Accounts in Admin → Users): **To invoice** lists delivered orders; **Make invoice** issues the tax invoice with the number from **Admin → Settings → Documents** (prefix + next number + digits, so it continues the Zoho series; no gaps, safe when two people issue at once). The invoice is locked; a mistake is fixed with **Cancel invoice** (full credit note `ZCN-2026-0001`), then a new invoice. Our TRN must be set first.
- **Payments**: cash or bank transfer (needs the reference), full or part; receipt voucher `ZRV-2026-0001`; a wrong entry is voided with a reason, never deleted. Due date = invoice date + credit days; after it the invoice is **Overdue**. The deal owner gets a "Collect payment" task on the due date, closed automatically when fully paid.
- **Overview**: owed, overdue, due in 7 days, collected this month, ageing; **Customers**: balances and a statement of account for any period (print/PDF).
- Rules in `src/lib/invoicing.ts`; numbering in `src/lib/doc-numbers.ts`; actions in `src/app/(app)/sales/order-actions.ts` and `src/app/(app)/accounts/actions.ts`; documents in `src/components/sales-document.tsx` and `money-documents.tsx`.

## Files

**Files** (`/files`) keeps shared documents in folders (customer POs, signed delivery notes, invoices and receipts, supplier and company documents). Up to 20 files of 20 MB each per upload: PDF, images, Word, Excel, PowerPoint, CSV, text, zip and emails. A file can be linked to an order or invoice and shows there too. Files are stored under `FILES_DIR` (default `./data/files`; in Docker the `files` volume) with random names; only the uploader or an admin can delete one.

## Security notes

- Nothing can be changed until the user punches in (checked in the browser and on the server).
- 5 wrong passwords lock that email for 15 minutes; an admin password reset unlocks it. Users change their own password under My account → Password.
- The database port is bound to 127.0.0.1 in `docker-compose.yml`; only the web container and this machine can reach it. The portal is meant for the office network (port 3200); put it behind HTTPS (Cloudflare Tunnel or Tailscale) and set `COOKIE_SECURE=true` before opening it to the internet.

## Mail app and mailbox

**Mail** (`/mail`) is a light mail client: the inbox (newest first, read live from the mail server), a reading pane, attachments to download, and Write / Reply / Reply all / Forward with attachments. Incoming HTML is sanitised on the server and shown in a locked-down iframe (no scripts; pictures from the internet stay hidden until "Load images"). Sending uses the user's own mailbox over SMTP (Hostinger by default), saves a copy in the Sent folder, and is limited to `MAIL_DAILY_LIMIT` recipients per person per 24 hours. Folder management, spam rules and searching other folders stay in webmail (link in the Mail header).

**Signatures:** an admin sets the company branding on **Admin > Email branding** (logo upload, address, website, accent colour, logo position, confidentiality line). Each user adds their job title and phone numbers under **My account**. The signature is added to every email, with the logo attached inside the email so it shows outside the company network.

### Connecting a mailbox

Each user connects their own mailbox under **user menu > My account** (the login is tested first, then stored encrypted with a key made from `AUTH_SECRET`; changing `AUTH_SECRET` means re-entering it). The background worker reads the newest 20 inbox messages every 5 minutes (30 after an error; a wrong password pauses the mailbox so it cannot lock) and keeps only sender, subject, time and read state. The server defaults to Hostinger (`MAIL_IMAP_HOST`, `MAIL_IMAP_PORT`, `MAIL_WEBMAIL_URL` in `.env`).

## Procurement

The screens follow [UI-GUIDELINES.md](UI-GUIDELINES.md): **Compare** is one table (a sticky header, each product with its supplier offers under it) with a Filters popover and on/off pills; **Overview** has KPI tiles, tabs and two charts; **Add price list** is one compact form ("How it works" is a popover); supplier and product pages use tabs.

Paste supplier WhatsApp price lists, let a **local AI model** turn them into structured rows, review, and compare prices across suppliers.

- **Overview** (`/procurement`): what needs you today (lists to review, failed, being read), suppliers that went quiet, and this week's price moves.
- **Add a price list** (`/procurement/import`): two ways in. **Excel price list** for distributors (see below), and **Paste WhatsApp text** for everyone else: paste the message as-is (emojis, `*bold*`, `@2850/-`), or upload / drop a WhatsApp **chat export** (`.txt`) and pick the message that is the price list. The supplier is auto-detected from signatures like `Supplier : Aman Star IT DXB` (or the chat sender), and the received date from the chat. `[10:32, 19/10/2026] Name:` prefixes from copy-paste are stripped.
- **Review** (`/procurement/import/[id]`): editable grid with a sticky header. Rows the rules doubt (price not in text, `512TB` storage, missing CPU) are highlighted. Products already known are matched automatically, similar ones are suggested ("Accept all matches", "Skip rows without price").
- **Compare** (`/procurement/compare`): search by model, part number or spec (`FM0013DX`, `probook 440`, `i5 13420h 16gb`, `ultra 7`). Each product lists every supplier's latest offer, with the best price highlighted, a trend arrow against that supplier's previous quote, and "saves up to X vs dearest". Filter by supplier category, ready stock only, price, brand and more; sort by suppliers, cheapest, biggest saving or newest. **Export CSV** (opens in Excel) and **Copy quote** (WhatsApp-ready text). Offers without a price show "Price on request". Old offers are greyed out.
- **Product** (`/procurement/products/[id]`): best / lowest-ever / average price and a price-over-time chart per supplier.
- **Price alerts** (`/procurement/alerts`): price drops (with "now the cheapest" flag), price rises, and suppliers that stopped sending lists. A badge in the sidebar counts this week's changes.
- **Suppliers** (`/procurement/suppliers`, `/procurement/suppliers/[id]`): each supplier has a **category** from the UAE IT trade, with filter chips and a badge everywhere (Compare, product, supplier page): Distributor, Big stockist, Market trader, DAFZA, JAFZA, SAIF Zone, Other free zone, Brand/OEM direct, Other. The detail page shows contact, how often they are the cheapest, their offers against the market best, and list history. Add or rename categories in `src/lib/supplier-types.ts`.
- **Search anywhere**: press `Ctrl K` (or `/`) to jump to a product or page.
- Also: price list history with filters and the original text, and an admin page for users, AI model and the "old offer" age.

## Claude connector: Website tools

The MCP connector (`/api/mcp`, code in `src/lib/mcp/`) has tools that let an AI agent look after the zeronixtech.com catalogue (`src/lib/mcp/website-tools.ts`, service layer `src/lib/website/agent-catalog.ts`). Every tool needs the **Website** app; a person without it gets `NO_ACCESS`. Write tools also need a connection made with **Write**, and run the portal's own check (app + punch-in for sales staff).

| Tool | Kind | What it does |
|---|---|---|
| `website_catalogue_summary` | read | Totals by status, category, brand, price shown / on request, SEO filled, locked, on sale, last change |
| `website_products` | read | Search and list products (filters, cursor paging), prices AED incl. VAT |
| `website_product_get` | read | One product in full: specs, images, SEO, canonical, the JSON-LD it outputs, warranty, variants |
| `website_price_history` | read | Every price-field change from the audit log (portal edits too), with `auditLogId` for rollback |
| `website_categories` | read | Category tree with counts and SEO fields |
| `website_update_price` | write | Compare-and-set price change (`expected_current_price_aed`) |
| `website_set_price_lock` | write | Lock / unlock a price against automatic repricing |
| `website_update_seo` | write | SEO title, meta, H1, description, features, specs, FAQs, alt texts, tags, related products (`expected_updated_at`) |
| `website_create_draft_product` | write | A new product, always a draft (duplicate check, brand-site pictures only) |
| `website_rollback_price` | write | Restore the price from before one audited change |

Error codes (the text starts with the code; `structuredContent.error.code` too): `NO_ACCESS`, `NOT_FOUND`, `INVALID_INPUT`, `INVALID_PRICE`, `PRICE_LOCKED`, `PROMO_ACTIVE`, `CONFLICT`, `CHANGE_TOO_LARGE` (over 10%, or a first price, without `allow_large_change`), `DUPLICATE`, `IMAGE_SOURCE_NOT_ALLOWED`.

No tool returns procurement data (supplier, cost, margin, the procurement product link), deletes, publishes, changes a web address or canonical, sets a sale price, or touches orders, quotes, invoices, payments or shipping. Every write is one audit_log row per field (who, which connection and tool, old, new, reason, sources) and refreshes the site, so the page, its JSON-LD and the Google / ChatGPT feeds change together. Sale prices and price locks are set in Website › Products; tests: `tests/website-agent-core.test.ts`, `tests/mcp-website.test.ts`.

## Claude connector: supplier bills

`src/lib/mcp/bill-tools.ts` (rules in `bill-draft.ts`, upload link in `bill-scan.ts`). Every tool needs the **Accounts** app; the two create tools also need a **Write** connection. Nothing here posts: a bill is saved as a draft of the portal's bill form, shared with everyone who has Accounts, and a person presses Save bill.

| Tool | Kind | What it does |
|---|---|---|
| `find_supplier` | read | Any supplier by name, TRN, their bill number or our ZBL number, with the open bill count |
| `list_bills` | read | Bills by date, supplier, VAT type (`vat`, `zero`, `rcm`) and status (`draft`, `posted`, `paid`) |
| `create_supplier` | write | A new supplier; `DUPLICATE` with the existing id when the name, TRN or phone is in use |
| `create_draft_bill` | write | The draft, its totals, warnings, a portal link and a one-time upload link for the scan |

Error codes: `DUPLICATE`, `TOTAL_MISMATCH` (lines + VAT more than AED 1 off the printed total; up to AED 1 is kept as round-off), `INVALID_VAT`, `INVALID_DATE`, `SUPPLIER_INACTIVE`, `NOT_FOUND`. The upload link takes `POST` multipart `file` (up to 5 PDF, PNG, JPG or WEBP, 20 MB together), once, for an hour. Tests: `tests/mcp-bills.test.ts`.

## Stack

Next.js 16 (App Router), React 19, shadcn/ui (Base UI) + Tailwind CSS 4, Zustand, TanStack Query + Table 9, PostgreSQL 16 + `pg_trgm`, Drizzle ORM, Ollama, Docker Compose.

## Distributor Excel price lists

Upload the distributor's `.xlsx` (for example the Mitsumi Lenovo sheet with one tab per category). It is read by **rules, not the AI**, so a 100-row workbook is ready in about a second and the result is exact and repeatable.

- **Per sheet:** the header row is found automatically (P/N, description, price, stock), group headings such as "ThinkPad L14 Gen 7" are used as model names, merged cells and repeated headers are handled, and a header that names the wrong columns falls back to what the data looks like. Hidden sheets are skipped.
- **Per row:** the comma-separated spec (`L14 PTL,U5-325,16GB DDR5,512GB SSD...`) becomes CPU (`Core Ultra 5 325`), RAM, storage, display, OS, GPU, plus warranty and keyboard layout in "extras" so the Arabic and English SKUs stay distinct. The P/N is the part number, so the same SKU from a market trader matches automatically. Monitors and accessories get their model code, size, resolution and type.
- **You confirm:** supplier (or create one with its category), **currency**, **price basis** (such as `FOB JA`, read from the price column header), price list date, and which sheets to include. The category of each sheet can be changed. Then you review the rows and save, like any other list.
- **Currency:** these sheets usually do not state one (the Mitsumi sheet says only "LIST PRICE FOB JA"), so you are asked. USD prices are converted at the rate on the Admin page (default 3.6725, the dirham peg) whenever prices are ranked, so a USD distributor price and an AED market price compare fairly. The price is always shown in its own currency, with "about AED x" and its basis beside it. Other currencies are only compared with themselves.
- **Basis matters:** "FOB Jebel Ali" or "ex-VAT" is not the same as a delivered price with VAT. The basis is stored per offer and shown next to the price so nobody compares them blindly.
- **Live feeds:** a supplier who publishes their stock sheet at a link (e.g. a published Google Sheet) can be connected on their Suppliers page (admin). The background scheduler re-reads it every N minutes with rules only (the local AI is not used), saves a new price list only when the sheet changed, and marks products that vanished from the sheet as out of stock. Try a link without saving: `npm run try-feed -- <link>`.
- Try a file without saving anything: `npm run try-excel -- "C:\path\list.xlsx"`.
- Only `.xlsx` is supported (not old `.xls`), up to 15 MB and 5,000 rows.

## How parsing works (pasted WhatsApp text)

1. **Pre-clean** (rules): strip emojis, WhatsApp markers and ™, find headings ("Desktops" becomes a category hint) and the supplier signature.
2. **Chunk**: split into product blocks; send at most 8 blocks per model call to keep context (and RAM) small.
3. **Local LLM** via Ollama with a **JSON schema** in `format`, so the output is always valid JSON. `temperature 0`, `think: false`, string length caps and a token cap stop runaway output.
4. **Post-fix** (rules): normalise brand / part number / RAM, detect currency, condition and stock notes, and flag suspicious values. A price the model reports must appear in the original text.
5. **Review**: nothing is saved until a person clicks Save. A block the model fails on becomes a manual row, so nothing is lost silently.
6. **Learning**: when a reviewer corrects rows, the corrected block is stored and used as an example the next time that supplier's list is parsed.
7. **Skip what is already known**: before the model runs, every block is compared with the reviewed rows from that supplier's last 10 saved lists. An identical block (ignoring case and spacing) is copied, including the reviewer's include/exclude choice, and never sent to the model. Suppliers re-post mostly the same list, so a repeat list that took ~7 minutes comes back in under a second; only new or changed items are read by the AI. A changed price changes the block text, so it is read again.

Products are matched across suppliers by brand + part number + CPU model + RAM. Family codes such as Lenovo `15IRH10` cover several configurations, which is why CPU and RAM are part of the key. A vaguer quote of the same SKU (`U7` vs `Core Ultra 7 256V`) still matches.

### Model and speed

| Model | RAM | Sample list, 23 items, CPU only |
|---|---|---|
| `qwen3.5:4b` (default) | ~3.4 GB | ~7 min, 23/23 prices correct |
| `qwen3.5:2b` | ~2.7 GB | ~6 min, messier part numbers |

Measured on an Intel i5-13500T with no GPU. Output speed (~5.5 tokens/s) is the bottleneck. Parsing runs in the background, so people can keep working and queue several lists. A machine with an NVIDIA GPU or Apple Silicon is 5 to 20 times faster with no code change. Change the model on the Admin page.

## Run locally (development)

Requires Node 22, Docker, and [Ollama](https://ollama.com) on the host.

```bash
cp .env.example .env            # then set AUTH_SECRET to a long random string
ollama pull qwen3.5:4b
docker compose up -d db         # Postgres on localhost:5433
npm install
npm run db:migrate
npm run dev                     # http://localhost:3100, first visit opens /setup to create the admin
```

The background schedulers (AI queue and live feeds) run inside the Next.js server (`RUN_WORKER=true`). The local model only runs after an admin presses **Start** on the Admin page (or "Read waiting lists now"); until then pasted WhatsApp lists wait in the queue and the model stays unloaded. To run it as its own process, set `RUN_WORKER=false` and start `npm run worker`.

## Run with Docker

```bash
cp .env.example .env            # set AUTH_SECRET
docker compose up -d --build    # db + web on http://localhost:3100, uses Ollama on the host
```

To run Ollama in Docker too (memory-capped by `OLLAMA_MEM_LIMIT`, model pulled automatically), set `DOCKER_OLLAMA_URL=http://ollama:11434` in `.env`, then run:

```bash
docker compose --profile ollama up -d --build
```

The web container applies migrations and seeds the admin user on start (`MIGRATE_ON_START=true`). Set `COOKIE_SECURE=true` when serving over HTTPS.

`GET /api/health` (public, no data) answers `{"status":"ok"}` when the server runs; Docker uses it as the web container healthcheck. `GET /api/health/db` also checks the database.

**Production (OVH, behind Caddy):** see [production/README.md](production/README.md): `docker-compose.prod.yml`, `production/deploy.sh`, `production/backup-postgres.sh`, `production/rollback.sh`.

### Backups

```bash
docker compose --profile backup up -d     # nightly: database dump + uploaded files into ./backups, kept BACKUP_KEEP_DAYS (default 14)
# restore the database:
gunzip -c backups/procurement-YYYYMMDD-HHMM.sql.gz | docker compose exec -T db psql -U zeronix procurement
# restore the uploaded files:
docker compose run --rm -v ./backups:/b --entrypoint sh web -c "tar xzf /b/files-YYYYMMDD-HHMM.tar.gz -C /app/data/files"
```

Copy `./backups` off the machine as well; a backup on the same disk does not survive a disk failure.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3100 |
| `npm test` | Unit tests (parsing rules, chunking, matching, search) |
| `RUN_LLM_TESTS=true npx vitest run tests/llm-accuracy.test.ts` | Accuracy test against the real local model |
| `npm run try-parse -- <file> [model]` | Parse a text file and print the rows |
| `npm run try-feed -- <link-or-csv> [currency]` | Read a supplier's live feed and print what a sync would create |
| `npm run try-excel -- <file.xlsx> [rows] [currency]` | Read a distributor Excel file and print what would be imported |
| `npm run db:generate` | New migration after changing `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` / `db:studio` | Database tasks |

## Layout

```
src/lib/parse/     preclean, chunk, postfix, match, pipeline   (rules + orchestration)
src/lib/llm/       schema (zod + JSON schema), prompt, Ollama provider
src/lib/parse/whatsapp.ts, chatprefix.ts   chat-export splitting, copy-paste prefix stripping
src/lib/parse/excel.ts, excel-read.ts      distributor Excel: header/columns, spec string, brand, basis
src/lib/supplier-types.ts, currency.ts, fx.ts   supplier categories, USD/AED conversion
src/lib/products.ts product matching / creation
src/lib/search.ts  compare query, trend (previous quote), sort
src/lib/alerts.ts  price moves, quiet suppliers, list counts
src/lib/export.ts  CSV export and pasteable quote text
src/worker/        schedulers: AI queue (admin Start/Stop), live feeds
src/app/(app)/(home)/ home screen          src/app/(app)/admin/  users, apps, AI, settings
src/app/(app)/procurement/   overview, compare, import, alerts, products, price-lists, suppliers
src/lib/apps.ts, app-nav.ts  app registry + access rules, per-app sidebar pages
src/db/            Drizzle schema + migrations
```
