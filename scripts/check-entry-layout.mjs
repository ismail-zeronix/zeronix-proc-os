/**
 * Layout check of the document editor (quote, sales order, invoice, bill), run before any change to it is called done.
 *
 *   npm run check:entry-layout            (a dev server on http://localhost:3101, the local database)
 *
 * It opens each page in Chrome as an admin, picks a test customer from the customer window and three test items
 * (ZZUI-1..3; all seeded here and deleted after), at desktop widths with the sidebar open and closed, a narrow laptop
 * and a phone, light and dark. It fails (exit 1) when:
 *   - the page scrolls sideways, or anything sticks out of its card;
 *   - two controls of a line overlap, or the header and the line columns do not line up;
 *   - the description is under 400px or 40% of the line table on a desktop (300px and 35% of a table under 900px), or a plain item line is taller than 64px;
 *   - the pinned bar's main button is off screen or under the round chat button;
 *   - the customer window does not fit the screen or cuts the name or address short, or the picked card has no address;
 *   - the top card (customer and details) is over 250px tall on a desktop (with a long test customer);
 *   - Tab does not go field by field (customer, details, then description, quantity, prices of each line in turn), stops
 *     on an icon button, or leaves the focused field under the pinned bar; Enter in a price does not go to the next line;
 *   - the leave question does not work: an untouched form asks, or Back, a link or a tab switch does not, or No loses a line;
 *   - the page throws an error.
 * Screenshots go to SHOTS (default: the system temp folder, entry-layout/).
 *
 * Env: BASE_URL (default http://localhost:3101), CHROME (path to chrome.exe), DATABASE_URL and AUTH_SECRET from .env.
 * It only runs against a database on this machine: it writes and deletes test items.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { SignJWT } from "jose";
import pg from "pg";
import puppeteer from "puppeteer-core";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const BASE = process.env.BASE_URL || "http://localhost:3101";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), "entry-layout");
const DB = process.env.DATABASE_URL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// [width, height, sidebar open, label]
const SIZES = [
  [1280, 800, true, "1280-sidebar"],
  [1366, 768, true, "1366-sidebar"],
  [1440, 900, false, "1440"],
  [1920, 1080, false, "1920"],
  [1100, 800, false, "1100"],
  [390, 844, false, "phone"],
];
const PAGES = [
  ["quote", "/sales/quotes/new", "#doc-co"],
  ["order", "/sales/orders/new", "#doc-co"],
  ["invoice", "/accounts/invoices/new", "#doc-co"],
  ["bill", "/accounts/bills/new", "#b-sup"],
];
const CUSTOMER = "ZZUI Test Customer General Trading and Contracting LLC";
const ADDRESS = "Office 2604, Floor 26, Prime Tower, Business Bay, Al Abraj Street, P.O. Box 123456, Dubai, United Arab Emirates";
// what Tab reaches after the customer, in order (a date box's day/month/year count once)
const TAB_ORDER = {
  quote: ["doc-valid", "doc-terms", "Standard 5%", "doc-owner", "doc-deal", "doc-contact", "Description", "Custom text", "Quantity", "Unit cost (AED)", "Margin %", "Unit price before VAT", "Description"],
  order: ["doc-terms", "Standard 5%", "doc-ref", "doc-owner", "doc-deal", "doc-contact", "Description", "Custom text", "Quantity", "Unit cost (AED)", "Margin %", "Unit price before VAT", "Description"],
  invoice: ["doc-co-addr", "doc-date", "doc-terms", "doc-ref", "Product sale", "doc-deal", "doc-supply", "Description", "Custom text", "Quantity", "Unit price before VAT", "VAT code", "Description", "Quantity"],
  bill: ["Add a supplier", "b-ref", "b-date", "b-terms", "b-cat", "b-order", "Description", "Quantity", "Unit cost before VAT", "VAT code", "Description", "Quantity"],
};

/** Runs in the page with the customer window open: it fits the screen and shows the whole name and the address. */
function measureCustomerList(customer, address) {
  const bad = [];
  const d = document.querySelector("[data-slot=dialog-content]");
  if (!d) return ["the customer window did not open"];
  const r = d.getBoundingClientRect();
  if (r.top < 0 || r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`the customer window does not fit the screen (${Math.round(r.left)},${Math.round(r.top)} – ${Math.round(r.right)},${Math.round(r.bottom)})`);
  if (d.scrollWidth > d.clientWidth + 1) bad.push("the customer window scrolls sideways");
  const row = [...d.querySelectorAll("[role=option]")].find((o) => o.textContent.includes(customer));
  if (!row) return [...bad, "the test customer is not in the list"];
  const nameEl = [...row.querySelectorAll("span")].find((e) => e.textContent === customer);
  if (!nameEl || nameEl.scrollWidth > nameEl.clientWidth + 1) bad.push("the customer name is cut short");
  if (!row.textContent.includes(address.slice(0, 40))) bad.push("the address is not shown under the name");
  if (row.getAttribute("aria-selected") !== "true") bad.push("the first row is not highlighted");
  return bad;
}

/** Runs in the page: every rule above, as a list of problems. */
function measure(desktop) {
  const bad = [];
  const rect = (e) => e.getBoundingClientRect();
  const visible = (e) => e.getClientRects().length > 0 && rect(e).width > 0 && getComputedStyle(e).visibility !== "hidden";
  const name = (e) => (e.getAttribute("aria-label") || e.id || e.textContent || e.tagName).trim().slice(0, 30);
  const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`page scrolls sideways by ${document.documentElement.scrollWidth - innerWidth}px`);

  // nothing sticks out of its card
  const cards = [...document.querySelectorAll("main section[aria-label]")].filter((p) => !p.parentElement.closest("main section[aria-label]"));
  for (const c of cards) {
    const R = rect(c);
    for (const e of c.querySelectorAll("*")) {
      if (!visible(e) || e.closest("[role=listbox]")) continue;
      const r = rect(e);
      if (r.right > R.right + 1 || r.left < R.left - 1) bad.push(`${c.getAttribute("aria-label")}: ${e.tagName} "${name(e)}" sticks out ${Math.round(Math.max(r.right - R.right, R.left - r.left))}px`);
    }
  }
  for (const a of cards) for (const b of cards) if (a !== b && a.compareDocumentPosition(b) & 4 && overlaps(rect(a), rect(b))) bad.push(`cards overlap: ${a.getAttribute("aria-label")} / ${b.getAttribute("aria-label")}`);

  // the lines: no two controls on top of each other; the header lines up with the cells
  const table = document.querySelector("section[aria-label=Lines] [role=table]");
  if (!table) bad.push("no line table");
  const rows = table ? [...table.querySelectorAll("[data-line]")] : [];
  for (const row of rows) {
    const ctl = [...row.querySelectorAll("input, textarea, select, button")].filter(visible);
    for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) if (!ctl[i].contains(ctl[j]) && !ctl[j].contains(ctl[i]) && overlaps(rect(ctl[i]), rect(ctl[j]))) bad.push(`line ${row.dataset.line}: "${name(ctl[i])}" overlaps "${name(ctl[j])}"`);
  }
  const head = table?.querySelector("[role=row]:not([data-line])");
  if (desktop && head && rows[0]) {
    const hs = [...head.children].map((e) => rect(e).left);
    const cs = [...rows[0].children].slice(0, hs.length).map((e) => rect(e).left);
    hs.forEach((x, i) => Math.abs(x - cs[i]) > 1 && bad.push(`column ${i + 1}: header at ${Math.round(x)}, cells at ${Math.round(cs[i])}`));
  }

  // the description gets the room; a plain item is one row
  const out = {};
  if (table && rows[0]) {
    const desc = rows[0].querySelector("[aria-label=Description]");
    out.descWidth = Math.round(rect(desc).width);
    out.tableWidth = Math.round(rect(table).width);
    // the widest column by far: at least 400px (about 55 characters a line) and 40% of the table (the quote has two
    // more number columns than the invoice)
    // a laptop with the Summary | Preview column beside the lines: the owner chose a wider column there (2026-12-09), so
    // 300px and 35% are enough; a longer name wraps
    const [px, share] = out.tableWidth < 900 ? [300, 0.35] : [400, 0.4];
    if (desktop && (out.descWidth < px || out.descWidth < out.tableWidth * share)) bad.push(`description ${out.descWidth}px of a ${out.tableWidth}px table (needs ${px}px and ${share * 100}%)`);
  }
  const plain = rows.find((r) => r.querySelector("[aria-label=Description]")?.value === "ZZUI test item 2");
  if (!plain) bad.push("item ZZUI-2 was not added");
  else {
    out.rowHeight = Math.round(rect(plain).height);
    if (desktop && out.rowHeight > 64) bad.push(`a plain item line is ${out.rowHeight}px tall (over 64)`);
  }

  // the top card stays short: two columns of small fields
  const header = document.querySelector("main section[aria-label$='and details']");
  if (!header) bad.push("no top card");
  else {
    out.headerHeight = Math.round(rect(header).height);
    // the test customer has a long name and a two-line address on purpose
    if (desktop && out.headerHeight > 250) bad.push(`the top card is ${out.headerHeight}px tall (over 250)`);
    if (document.querySelector("#doc-co") && !header.textContent.includes("Prime Tower") && !header.querySelector("textarea")?.value.includes("Prime Tower")) bad.push("the customer card does not show the address");
  }

  // the main button stays on screen, clear of the chat button
  const bar = document.querySelector("[role=region][aria-label='Total and actions']");
  const main = bar && [...bar.querySelectorAll("button")].at(-1);
  if (!main) bad.push("no pinned bar");
  else {
    const r = rect(main);
    if (r.top < 0 || r.bottom > innerHeight) bad.push(`main button off screen (top ${Math.round(r.top)}, bottom ${Math.round(r.bottom)})`);
    for (const f of document.querySelectorAll("button")) if (f !== main && visible(f) && getComputedStyle(f).position === "fixed" && overlaps(rect(f), rect(bar))) bad.push(`total or main button under "${name(f)}"`);
  }
  return { bad: [...new Set(bad)].slice(0, 12), ...out };
}

/** Back, a link and a tab switch each ask once something is typed; No keeps it, Yes leaves; an untouched form never asks. */
async function leaveQuestion(page) {
  const bad = [];
  const asked = () => page.evaluate(() => document.querySelector("[role=alertdialog]")?.textContent ?? "");
  const press = (re) => page.evaluate((s) => [...document.querySelectorAll("button, a, [role=radio]")].find((b) => new RegExp(s).test(b.textContent.trim()) && b.getClientRects().length)?.click(), re);
  const text = () => page.evaluate(() => document.querySelector("[aria-label=Description]")?.value);
  const at = () => new URL(page.url()).pathname;
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE + "/accounts/invoices", { waitUntil: "domcontentloaded" });
  await sleep(2000);
  await press("^New invoice$");
  await sleep(2500);
  await page.goBack();
  await sleep(1500);
  if (at() !== "/accounts/invoices" || (await asked())) bad.push("an untouched form asked before leaving");
  await press("^New invoice$");
  await sleep(2500);
  await page.waitForSelector("[aria-label=Description]");
  await page.type("[aria-label=Description]", "ZZUI typed line");
  const ways = { Back: () => page.goBack(), "A link": () => page.evaluate(() => document.querySelector('a[href="/accounts/bills"]').click()), "The Quote tab": () => press("^Quote$") };
  for (const [name, go] of Object.entries(ways)) {
    await go();
    await sleep(900);
    if (!(await asked())) bad.push(`${name} did not ask`);
    await press("^No, stay here$");
    await sleep(600);
    if (at() !== "/accounts/invoices/new" || (await text()) !== "ZZUI typed line") bad.push(`${name}, then No: the line is gone (${at()})`);
  }
  await press("^Quote$");
  await sleep(700);
  await press("^Yes$");
  await sleep(3500);
  if (at() !== "/accounts/quotes/new" || (await text()) !== "ZZUI typed line") bad.push(`the Quote tab, then Yes: ${at()}, "${await text()}"`);
  const draft = page.url();
  await page.type("[aria-label=Description]", "!");
  await page.evaluate(() => document.querySelector('a[href="/accounts/bills"]').click());
  await sleep(700);
  await press("^Yes, leave$");
  await sleep(3000);
  if (at() !== "/accounts/bills") bad.push(`Yes, leave stayed on ${at()}`);
  await page.goto(draft, { waitUntil: "domcontentloaded" });
  await sleep(2500);
  if (!(await text())?.includes("!")) bad.push(`the draft came back as "${await text()}"`);
  return bad;
}

(async () => {
  const host = DB && new URL(DB).hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error(`Refusing to run: DATABASE_URL is not on this machine (${host}).`);
  fs.mkdirSync(SHOTS, { recursive: true });
  const db = new pg.Client({ connectionString: DB });
  await db.connect();
  const clean = async () => {
    await db.query("delete from doc_drafts where title like '%ZZUI%'");
    await db.query("delete from items where sku like 'ZZUI-%'");
    await db.query("delete from companies where name like 'ZZUI Test Customer%'");
  };
  await clean();
  await db.query("insert into companies (name, name_norm, address, trn, phone, emirate, is_customer) values ($1, $2, $3, '100123456700003', '+971 50 000 0000', 'Dubai', true)", [CUSTOMER, CUSTOMER.toLowerCase().replace(/[^a-z0-9]/g, ""), ADDRESS]);
  for (let i = 1; i <= 3; i++)
    await db.query("insert into items (sku, name, description, sale_price, purchase_price, track_stock) values ($1, $2, $3, $4, $5, false)", [`ZZUI-${i}`, `ZZUI test item ${i}`, i === 1 ? "Intel Core i7-1365U, 16GB DDR5, 512GB SSD, 14 inch FHD, Windows 11 Pro" : "", 100 * i, 80 * i]);

  const token = await new SignJWT({ name: "Layout check", email: "check@local", role: "admin" }).setProtectedHeader({ alg: "HS256" }).setSubject("1").setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-first-run"] });
  const page = await browser.newPage();
  const errors = [];
  // the browser's own "leave this page?" when the next page opens before the draft is saved
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 300)));
  const results = [];
  // the check types a line by hand and knows the default columns: "lines from Items only" and the saved columns are off while it runs
  const { rows: screen } = await db.query("select key, value from settings where key = $1", ["doc_editor"]);
  const { rows: itemsOnly } = await db.query("select organization_id id from accounting_settings where invoice_items_only");
  try {
    await db.query("update accounting_settings set invoice_items_only = false where invoice_items_only");
    await db.query("delete from settings where key = $1", ["doc_editor"]);
    // the app keeps settings in memory (lib/org-config.ts): tell it to read them again
    await db.query("select pg_notify('zx_config', '*')");
    await sleep(500);
    await page.setCookie({ name: "zp_session", value: token, domain: new URL(BASE).hostname, path: "/" });
    for (const [w, h, sidebar, label] of SIZES)
      for (const dark of [false, true]) {
        await page.setViewport({ width: w, height: h, isMobile: w < 768, hasTouch: w < 768 });
        await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }]);
        for (const [pageName, url, customer] of PAGES) {
          const tag = `${pageName}-${label}${dark ? "-dark" : ""}`;
          const before = errors.length;
          await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 240000 });
          await page.waitForSelector(customer, { timeout: 240000 });
          await sleep(1500);
          if (w >= 768) {
            const state = await page.evaluate(() => document.querySelector("[data-slot=sidebar]")?.getAttribute("data-state"));
            if (state && (state === "expanded") !== sidebar) {
              await page.click("[data-sidebar=trigger]");
              await sleep(600);
            }
          }
          // the customer window: opened by typing on the box, then Enter picks the first match
          let listBad = [];
          if (pageName !== "bill") {
            await page.focus(customer);
            await page.keyboard.type("zzui test");
            await page.waitForSelector("[aria-label='Search customers']", { timeout: 20000 });
            await sleep(1500);
            listBad = await page.evaluate(measureCustomerList, CUSTOMER, ADDRESS);
            if ((label === "1440" || label === "phone") && !dark) await page.screenshot({ path: path.join(SHOTS, `${tag}-customers.png`) });
            await page.keyboard.press("Enter");
            await sleep(2000);
          }
          await page.evaluate(() => [...document.querySelectorAll("section[aria-label=Lines] button")].find((b) => b.textContent.includes("Item list"))?.click());
          await page.waitForSelector("[aria-label='Search items']", { timeout: 20000 });
          // each by its own SKU: the database may hold other items
          for (let i = 1; i <= 3; i++) {
            await page.type("[aria-label='Search items']", `zzui-${i}`);
            await sleep(1200);
            await page.keyboard.down("Shift");
            await page.keyboard.press("Enter");
            await page.keyboard.up("Shift");
            await sleep(200);
          }
          await page.keyboard.press("Escape");
          await sleep(800);
          const r = await page.evaluate(measure, w >= 1024);
          r.bad.push(...listBad);
          if (w >= 1024) {
            // Tab from the customer goes field by field, never onto an icon button, never under the pinned bar
            await page.focus(customer);
            const seen = [];
            for (let i = 0; i < 24 && seen.length < TAB_ORDER[pageName].length; i++) {
              await page.keyboard.press("Tab");
              const f = await page.evaluate(() => {
                const e = document.activeElement;
                const bar = document.querySelector("[role=region][aria-label='Total and actions']")?.getBoundingClientRect();
                const r = e.getBoundingClientRect();
                return { id: (e.id && !e.id.startsWith("base-ui-") ? e.id : "") || e.getAttribute("aria-label") || (e.textContent || "").trim().slice(0, 20) || e.tagName, under: !!bar && !e.closest("[role=region]") && r.bottom > bar.top + 2 && r.top < bar.bottom };
              });
              if (f.under) r.bad.push(`Tab: "${f.id}" is under the pinned bar`);
              if (seen.at(-1) !== f.id) seen.push(f.id);
            }
            const want = TAB_ORDER[pageName];
            if (seen.join(" > ") !== want.join(" > ")) r.bad.push(`Tab order: ${seen.join(" > ")}`);
            // Enter in a price goes to the next line's description
            const price = pageName === "bill" ? "Unit cost before VAT" : "Unit price before VAT";
            await page.evaluate((p) => document.querySelector(`[data-line] [aria-label='${p}']`)?.focus(), price);
            await page.keyboard.press("Enter");
            const next = await page.evaluate(() => {
              const e = document.activeElement;
              const rows = [...document.querySelectorAll("[role=row][data-line]")];
              return { label: e.getAttribute("aria-label"), row: rows.indexOf(e.closest("[data-line]")) };
            });
            if (next.label !== "Description" || next.row !== 1) r.bad.push(`Enter in the first price went to "${next.label}" on line ${next.row + 1}`);
          }
          // the item card on the first line shows the SKU (once per page, light, 1440)
          if (label === "1440" && !dark) {
            await page.click("[data-line] button[aria-label^='Item ZZUI-1']");
            await sleep(500);
            const card = await page.evaluate(() => document.querySelector("[data-slot=popover-content]")?.textContent ?? "");
            if (!card.includes("ZZUI-1")) r.bad.push("the item card does not show the SKU");
            await page.screenshot({ path: path.join(SHOTS, `${tag}-item-card.png`) });
            await page.keyboard.press("Escape");
            await sleep(300);
          }
          if (errors.length > before) r.bad.push(...errors.slice(before).map((e) => `page error: ${e}`));
          await page.screenshot({ path: path.join(SHOTS, `${tag}.png`) });
          results.push({ tag, ...r });
        }
      }
    results.push({ tag: "leave question", bad: await leaveQuestion(page).catch((e) => [e.message]) });
  } finally {
    for (const x of screen) await db.query("insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value", [x.key, x.value]);
    await db.query("update accounting_settings set invoice_items_only = true where organization_id = any($1)", [itemsOnly.map((o) => o.id)]);
    await db.query("select pg_notify('zx_config', '*')");
    await browser.close();
    await clean();
    await db.end();
  }
  let failed = 0;
  for (const r of results) {
    const ok = !r.bad.length;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${r.tag.padEnd(28)} description ${r.descWidth ?? "-"}/${r.tableWidth ?? "-"}px, item line ${r.rowHeight ?? "-"}px, top card ${r.headerHeight ?? "-"}px`);
    for (const b of r.bad) console.log(`       - ${b}`);
  }
  console.log(`\n${results.length - failed} of ${results.length} passed. Screenshots: ${SHOTS}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
