export { LATEST_RELEASE } from "@/lib/changelog-version";

/**
 * "What's new" (/changelog): the releases an organisation on the SaaS install can see, newest first, one per ISO week
 * (CalVer "year.week"). Written by hand from the git history in plain words: what the apps and the account itself gained.
 *
 * To add a release: put a new object first, set LATEST_RELEASE in lib/changelog-version.ts to its version, and list
 * the commits it covers. tests/changelog.test.ts checks the order, the weeks and the app keys.
 */

export type ChangeKind = "new" | "improved" | "fixed";

/** The part of the system a change is in, as it was called then: the name and colour of its tag. */
export const CHANGE_AREAS = {
  crm: { label: "CRM", color: "var(--app-crm)" },
  sales: { label: "Sales", color: "var(--app-sales)" },
  projects: { label: "Projects", color: "var(--app-projects)" },
  tasks: { label: "Tasks", color: "var(--app-tasks)" },
  chat: { label: "Chat", color: "var(--app-chat)" },
  files: { label: "Files", color: "var(--app-files)" },
  accounts: { label: "Accounts", color: "var(--app-accounts)" },
  inventory: { label: "Inventory", color: "var(--app-inventory)" },
  admin: { label: "Admin", color: "var(--app-admin)" },
  portal: { label: "Everywhere", color: "var(--muted-foreground)" },
  account: { label: "Account", color: "var(--muted-foreground)" },
} as const;
export type ChangeArea = keyof typeof CHANGE_AREAS;

export interface ChangeItem {
  kind: ChangeKind;
  area: ChangeArea;
  text: string;
  /** Only an organisation's admins can use it (billing, invitations, data download). */
  admins?: boolean;
}

export interface Release {
  /** "2026.48": the ISO year and week, which falls between from and to. */
  version: string;
  /** First and last day it covers (YYYY-MM-DD). */
  from: string;
  to: string;
  title: string;
  summary: string;
  items: ChangeItem[];
  /** Short hashes on the saas branch, for reference. */
  commits: string[];
}

export const CHANGE_KINDS: readonly { key: ChangeKind; label: string; color: string }[] = [
  { key: "new", label: "New", color: "var(--series-3)" },
  { key: "improved", label: "Improved", color: "var(--series-1)" },
  { key: "fixed", label: "Fixed", color: "var(--series-4)" },
];

export const RELEASES: Release[] = [
  {
    version: "2026.51",
    from: "2026-12-14",
    to: "2026-12-20",
    title: "A new menu, a home for each job, and Oman",
    summary: "Zidran has a new name and look, one simple menu with the pages of each app on top, an overview in every main app, and everything a company in Oman needs.",
    items: [
      { kind: "new", area: "portal", text: "A simpler menu: it lists your apps only, and the pages of the app you are in are tabs at the top. Search, New, chat and alerts each have one place, in the top bar." },
      { kind: "new", area: "portal", text: "Sales, Purchases, Inventory and Accounting open on an overview: the month's figures, what is waiting, and what needs you, each with a link to the list behind it." },
      { kind: "new", area: "portal", text: "A home made for your job: the owner sees the whole company, sales people their day and their target, the accountant the money, the store keeper deliveries and stock." },
      { kind: "new", area: "sales", text: "A monthly sales target for each person, set in Settings › People. Their home shows how far they are.", admins: true },
      { kind: "new", area: "accounts", text: "Companies in Oman: rials with three decimals, Omani VAT codes and the VAT return in the boxes of the Omani form. Check the return with your accountant before you file it." },
      { kind: "new", area: "accounts", text: "Not registered for VAT? Leave the date empty in Settings › Tax: your invoices then carry no VAT, and the VAT your suppliers charge becomes part of the cost. When you register, enter the date and everything from that day carries VAT.", admins: true },
      { kind: "new", area: "sales", text: "One record for everyone you deal with: a customer who also sells to you is now one contact, with what they owe, what you owe and every paper on one page. If you add a name, phone or tax number you already have, you are shown it first." },
      { kind: "new", area: "sales", text: "The same company twice? Merge the two from the contact's page: papers, people, notes and balances come together. You see what moves and what differs before you agree." },
      { kind: "new", area: "sales", text: "Payment terms and a credit limit for each customer. A new invoice fills in their terms, and warns you when it takes them over the limit." },
      { kind: "new", area: "accounts", text: "Correct a saved invoice, bill, expense or payment with Edit. The number stays, the books and the stock follow, and the page keeps who changed what and why. A day that is closed or in a filed VAT return cannot change: there you use a credit or debit note." },
      { kind: "new", area: "sales", text: "One screen for quotes, invoices and bills: find an item by typing on the line, go from line to line with Enter, and see the paper as it will print beside what you type." },
      { kind: "new", area: "sales", text: "Drafts: a new quote, invoice or bill saves itself while you type. Open it again from Drafts on the list. It takes its number only when you issue it." },
      { kind: "new", area: "sales", text: "Paid now: tick it on a new invoice and the receipt is made with it, in cash or to your bank account." },
      { kind: "new", area: "sales", text: "Papers in Arabic: quotes, invoices, credit notes, delivery notes, receipts and statements in English, in Arabic and English, or in Arabic, with the amount in Arabic words. Choose the usual language in Settings › Paper design; a customer can have their own. Enter your Arabic name in Settings › Company." },
      { kind: "new", area: "sales", text: "Send any paper: invoices, receipts, statements, credit notes, orders and delivery notes go by email with the PDF attached, or by WhatsApp. A late invoice offers a reminder. Write your own texts, and choose where answers go, in Settings › Texts and email." },
      { kind: "new", area: "portal", text: "Help on every page: press Help in the menu and read how it is done, step by step, beside the page you are on. The search finds answers too. You see only what you can use." },
      { kind: "new", area: "portal", text: "Set-up for a new company: seven short steps for your details, VAT, the first day of your books, the money you start with, your papers and your team, with your own invoice beside them. Stop whenever you like; everything is saved together at the end.", admins: true },
      { kind: "new", area: "portal", text: "Bring in your data: customers, suppliers, items, stock, unpaid invoices and bills, and the trial balance, from Excel or CSV files as Zoho Books, QuickBooks, Tally or Odoo give them. You see every row and what is wrong with it before anything is saved, the balances are compared with each other, and an import can be taken back.", admins: true },
      { kind: "new", area: "accounts", text: "Purchase orders: order from a supplier on your own paper, send it by email or WhatsApp, and see what is still to come and what is late. When the goods arrive, make the bill from the order, for all of it or a part." },
      { kind: "new", area: "inventory", text: "Units: sell and buy an item by the piece, the carton or the pallet, each with its own price. Choose the unit on the line; the paper shows it, and stock is always counted in pieces. A customer can give back a few pieces of a carton." },
      { kind: "new", area: "inventory", text: "Barcodes: give an item, and each of its units, its barcode. Scan it on a quote, an invoice, a bill or a stock count and the line fills itself in." },
      { kind: "new", area: "accounts", text: "Bank and cash: every account with its balance from the books, each line in and out, and the balance after it. Move money between accounts, and enter what the owner puts in or takes out, bank interest and bank charges." },
      { kind: "new", area: "accounts", text: "Cheques: take or pay by cheque with its number, bank and date. A list shows which are in hand, which to deposit today and which came back. The bank balance changes only on the day a cheque is cleared, and when one is returned the invoice or bill is owed again." },
      { kind: "new", area: "accounts", text: "Check your books with the bank: add the statement as Excel or CSV, and each line finds its entry in your books. Enter what is missing straight from the line, and finish when the difference is zero. What was agreed cannot change afterwards without opening the statement again." },
      { kind: "new", area: "accounts", text: "Month end: one list of what to finish before you close a month, from orders with no invoice to cheques, bank statements, stock and VAT. Each line says what is open and takes you there. Close the month from the same page." },
      { kind: "new", area: "accounts", text: "Your books are checked every night against your papers: what customers owe, what you owe, advances, cheques, stock and VAT. If something does not agree, you get an alert with the amount." },
      { kind: "improved", area: "portal", text: "A fresh home page: a blue band with your greeting and the papers you make most, one press away. Buttons, tables, fields and lists now share one set of colours made from the Zidran logo." },
      { kind: "improved", area: "sales", text: "Write quotes, invoices, bills and purchase orders without the mouse. Arrow keys and Enter choose from a list, the down arrow on an empty line shows what you sell most, Alt+L adds a line and Ctrl+Enter saves. The keyboard button at the top lists them all." },
      { kind: "improved", area: "portal", text: "Safer accounts: passwords that are easy to guess are refused, and nobody can change a person who may do more than they may." },
      { kind: "improved", area: "portal", text: "Faster pages for companies with many papers: with 14,000 invoices, the list of customers and the bank page open up to six times faster." },
      { kind: "fixed", area: "sales", text: "Customers: Sales now shows what you invoiced, less credit notes, also for invoices made without an order. Last paid is right for companies with very many receipts." },
      { kind: "fixed", area: "accounts", text: "A VAT return can be filed after its month was closed." },
      { kind: "new", area: "accounts", text: "Card is now its own way to pay, beside cash and bank transfer." },
      { kind: "improved", area: "sales", text: "Quotes and orders take part quantities, such as 12.5 m3 or 0.75 kg." },
      { kind: "improved", area: "accounts", text: "One rule for what goods cost: an item you keep in stock is an asset until you sell it, then a cost at its average price. Everything else you buy is a cost on the day of the bill. Credit notes no longer ask you to type a cost." },
      { kind: "new", area: "accounts", text: "How this was booked: bills, invoices and stock adjustments show the accounts they were booked to, each with one plain sentence." },
      { kind: "improved", area: "accounts", text: "What a sale cost, and the profit reports, now always agree with your profit and loss. The second profit report, made from documents only, is gone." },
      { kind: "improved", area: "admin", text: "One Settings screen for the whole company, with a list of every page at the side.", admins: true },
      { kind: "improved", area: "crm", text: "The CRM and Projects overviews use the same slim row of figures as the other apps, and each figure opens its list where there is one." },
      { kind: "improved", area: "chat", text: "Chat opens from the top bar (or Alt+C) instead of a round button over the page. On a phone it is in the menu." },
    ],
    commits: ["bd47810", "f4a1928", "13b6783", "14ba166", "40680fe"],
  },
  {
    version: "2026.48",
    from: "2026-11-23",
    to: "2026-11-29",
    title: "Items, stock, trials and your own data",
    summary: "Items and stock arrive, settings move into each app, and your account gets trials, emailed invitations, password resets and a full data download.",
    items: [
      { kind: "new", area: "inventory", text: "Inventory app: stock on hand for each item at weighted-average cost, serial numbers, a stock card per item and stock adjustments. Stock stays off until your accountant starts it with an opening count, and a dry run shows the result first." },
      { kind: "new", area: "sales", text: "Items: one list of the goods and services you sell, in categories. Pick an item on quote, order, invoice, bill and note lines instead of typing it each time." },
      { kind: "new", area: "accounts", text: "Serial numbers on bills, invoices and credit and debit notes, printed under the line." },
      { kind: "new", area: "accounts", text: "Make an invoice straight from an open order, without a delivery note first." },
      { kind: "new", area: "admin", text: "Business type and industry: tell the portal whether you sell goods or services and what you do, and it starts with settings that fit. Everything can still be changed.", admins: true },
      { kind: "new", area: "account", text: "Invitations arrive by email, for a new company's first admin and for every colleague an admin invites. The link is still shown, so you can also send it yourself.", admins: true },
      { kind: "new", area: "account", text: "\"Forgot password?\" on the sign-in page emails a one-time link that works for an hour. Setting the new password signs you out on every other device." },
      { kind: "new", area: "account", text: "Free trial for new companies, with reminders in the bell and by email 7, 3 and 1 day before it ends, a notice at the top in the last week and a plan card in Admin.", admins: true },
      { kind: "new", area: "account", text: "\"Request a free trial\" on the sign-in page: we review each request and email the invitation." },
      { kind: "new", area: "account", text: "Download all your data from Admin › Settings › Your data: one ZIP with a spreadsheet file for each kind of record and every file you uploaded. Passwords and keys are never included.", admins: true },
      { kind: "new", area: "account", text: "Closing your company: download your data first, then deletion is set 30 days ahead and can still be cancelled until then.", admins: true },
      { kind: "improved", area: "admin", text: "Settings by app: each app has its own Settings page. Document templates, letterhead and numbering are in Admin › Settings, your TRN in Company & branding, quote defaults and credit terms in Sales. Old addresses still lead to the right page." },
      { kind: "improved", area: "sales", text: "Delivery notes have a Plain print option: the customer, lines and total, with none of your company details, logo or signature." },
      { kind: "improved", area: "portal", text: "Faster pages: settings and branding are read once and kept until they change, and badges, the bell and chat need fewer requests." },
      { kind: "improved", area: "account", text: "Backups are encrypted and also copied off the server, kept for 30 days, and restoring them is tested regularly." },
      { kind: "fixed", area: "portal", text: "Print pages: the Back and Print buttons are readable in the dark theme." },
    ],
    commits: ["746cb4c", "eff0055", "41ec1e6", "d9568a3", "e6cb7bd", "e6a7a14", "db1e795", "0e5edcb", "a1e49af"],
  },
  {
    version: "2026.47",
    from: "2026-11-09",
    to: "2026-11-22",
    title: "Security update",
    summary: "A quiet fortnight for the apps you use: a security update and stricter checks before every release.",
    items: [
      { kind: "improved", area: "portal", text: "Security update: the portal runs on Next.js 16.4.6, which closes a published security advisory." },
      { kind: "improved", area: "portal", text: "Every change is checked before release, now including the links between pages, so a broken link is caught before you see it." },
    ],
    commits: ["e1e2894", "6bc1272"],
  },
  {
    version: "2026.45",
    from: "2026-11-02",
    to: "2026-11-08",
    title: "Your own company, a full ledger and the phone app",
    summary: "Every company gets its own private space, Accounts becomes a full double-entry ledger with UAE VAT, and the portal installs on your phone.",
    items: [
      { kind: "new", area: "account", text: "Your own private company: every record belongs to it, and the database itself keeps every other company out." },
      { kind: "new", area: "account", text: "Your company's name and initial in the header and sidebars, and a getting-started checklist on Home for admins (company details, logo, TRN, bank account, document look, inviting your team) that ticks itself as you go." },
      { kind: "new", area: "account", text: "Join by invitation: a one-time link where each person sets their own name and password." },
      { kind: "new", area: "account", text: "Support visits are on record: when our support team opens your account to help, it is read-only unless a reason is given, and every visit is listed in Admin › Users, where it cannot be removed.", admins: true },
      { kind: "new", area: "account", text: "Terms of service and privacy notice, linked from the sign-in and invitation pages." },
      { kind: "new", area: "accounts", text: "Double-entry ledger posted straight from your documents, with a chart of accounts, journals, opening balances and a report centre (PDF, Excel and CSV)." },
      { kind: "new", area: "accounts", text: "UAE VAT: a tax code on every line, reverse charge and imports, a VAT 201 page with a filing lock, and the FTA Audit File." },
      { kind: "new", area: "accounts", text: "Credit notes for part of an invoice, supplier debit notes, refunds of advances, and one receipt or payment across several documents." },
      { kind: "new", area: "accounts", text: "Document templates: Classic, Bold or Minimal, with your own colours, font, layout and what shows, and a live A4 preview." },
      { kind: "new", area: "portal", text: "Notifications bell: what is assigned to you, plus alerts for leads not contacted, quotes not followed up, deals gone quiet, overdue tasks and projects past target. Each one clears itself when the work is done." },
      { kind: "new", area: "crm", text: "Next follow-up date on deals, cleared when you log a call, message, email or meeting." },
      { kind: "new", area: "portal", text: "Install the portal on your phone: a home-screen app with a bottom bar (Home, Chat, Tasks, Alerts, Menu) and an offline page." },
      { kind: "improved", area: "crm", text: "CRM lists load 50 at a time, with tick boxes and bulk actions: move stage, mark lost, qualify, email or delete." },
      { kind: "improved", area: "crm", text: "Board columns show 20 cards with Show more, and cards keep their full height while the column scrolls." },
      { kind: "improved", area: "portal", text: "Phones: lists show as labelled cards, quotes and invoices as a scaled-down A4 page, and typing no longer zooms the page on iPhone." },
      { kind: "improved", area: "portal", text: "Home: a compact greeting and app launcher. Punch in and out from the clock in the header, on every page." },
      { kind: "improved", area: "accounts", text: "Invoices, statements and proposals print your default bank account, now with SWIFT code and account holder." },
      { kind: "improved", area: "account", text: "Security: changing a password or \"Sign out everywhere else\" ends every other session at once, wrong passwords are limited per network, and more actions are kept in the audit trail." },
      { kind: "fixed", area: "sales", text: "One rounding rule everywhere: VAT comes out the same whether a quote is invoiced directly or through an order, and the VAT on each line adds up to the total." },
      { kind: "fixed", area: "sales", text: "Profit is shown in full only when every line has a cost; otherwise it is labelled as partial." },
      { kind: "fixed", area: "sales", text: "Accepting a quote works the same from the quote, Mark as won, making the order or invoicing directly, and cancelling an order reopens its quote." },
      { kind: "fixed", area: "accounts", text: "Issued invoices, receipts and vouchers keep the company details they were issued with." },
      { kind: "fixed", area: "portal", text: "Impossible dates such as 31 February are refused with a plain message." },
    ],
    commits: ["9cda949", "0ec0b8b", "f108c3a", "cea6d4e", "9814323", "6630949", "e96c585", "0e12cce", "d6b6ce6", "c9bbb14", "68e308e", "a3bb9e7", "20c1b6d", "7728fca"],
  },
  {
    version: "2026.44",
    from: "2026-10-26",
    to: "2026-11-01",
    title: "One-page quotes and customer owners",
    summary: "Quotes and invoices share one clean A4 layout, and every customer has its own salespeople.",
    items: [
      { kind: "new", area: "sales", text: "Customer owners: each customer has its salespeople, with a customers list, a company profile and a sales dashboard." },
      { kind: "new", area: "sales", text: "Quotes: owners edit quotes in their own name, and a quote can be zero-rated and carry a billing address." },
      { kind: "improved", area: "sales", text: "The quote is one page again, and quote, proforma, delivery note, tax invoice and credit note share one A4 layout: the table head repeats on every page, totals never split and quote PDFs carry page numbers." },
      { kind: "improved", area: "chat", text: "The chat button no longer covers buttons at the bottom of a page." },
      { kind: "fixed", area: "portal", text: "My account: password errors show in plain words instead of an error code." },
      { kind: "fixed", area: "sales", text: "Searching for text with % or _ in it finds what you typed." },
    ],
    commits: ["51793c4", "d134bea", "c815753", "f988464"],
  },
  {
    version: "2026.43",
    from: "2026-10-19",
    to: "2026-10-25",
    title: "The portal opens",
    summary: "The first release: CRM, quotes, order to cash, purchases, reports, projects, tasks, files and team chat in one place.",
    items: [
      { kind: "new", area: "portal", text: "Home: a greeting, app tiles with what is waiting in each, this week's numbers and widgets." },
      { kind: "new", area: "crm", text: "CRM: pipeline board, deals, companies and contacts, a genuine-lead checklist, a timeline on every deal and an overview dashboard." },
      { kind: "new", area: "crm", text: "Leads beside Deals, with Qualify. Mark as won turns the deal's company into a customer and accepts the winning quote." },
      { kind: "new", area: "sales", text: "Quotes with VAT and numbering, print and PDF, and a ready WhatsApp text. A quote can stand alone, without a deal." },
      { kind: "new", area: "sales", text: "Order to cash: sales orders, delivery notes, tax invoices, credit notes, payments and statements, all with print and PDF." },
      { kind: "new", area: "accounts", text: "Purchases: supplier bills, expenses and payments made, with what you owe each supplier and their statement." },
      { kind: "new", area: "accounts", text: "Reports: profit and loss, VAT summary, who owes what (ageing), sales by customer and salesperson, profit per order and cash in and out. Opening balances for invoices and bills from before you started." },
      { kind: "new", area: "projects", text: "Projects: project deals, a BOQ with margins, checklists for each project type, and a proposal editor with print and PDF." },
      { kind: "new", area: "tasks", text: "Tasks: my tasks and team tasks, quick add from the header, and a Home widget." },
      { kind: "new", area: "files", text: "Files: shared documents in folders, linked to companies, deals, orders and invoices." },
      { kind: "new", area: "chat", text: "Team chat: direct messages, channels, deal threads, replies, reactions, @mentions with live record cards, and a full chat page with search." },
      { kind: "new", area: "portal", text: "Punch in and out, with work hours, from the clock in the header." },
      { kind: "new", area: "admin", text: "Admin: people and the apps each can open, who sees all deals or only their own, and company settings.", admins: true },
    ],
    commits: ["a72a92f", "b6700e6", "14bdd20", "32afd3b", "5874c6c", "f386838", "aa2ee2f", "fa229cd", "54975c8", "424e5dc", "6e194a3", "be37db7", "85fc6ce", "b74fc34", "7d64af7", "0a76eea", "36820be", "2cb8d96", "1da60c1", "407a65d"],
  },
];

/** "23–29 Nov 2026", "26 Oct – 1 Nov 2026". */
export function releaseDates(r: Pick<Release, "from" | "to">): string {
  const day = (s: string) => new Date(s + "T00:00:00Z");
  const a = day(r.from);
  const b = day(r.to);
  const month = (d: Date) => d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  const year = b.getUTCFullYear();
  if (a.getUTCFullYear() !== year) return `${a.getUTCDate()} ${month(a)} ${a.getUTCFullYear()} – ${b.getUTCDate()} ${month(b)} ${year}`;
  if (month(a) !== month(b)) return `${a.getUTCDate()} ${month(a)} – ${b.getUTCDate()} ${month(b)} ${year}`;
  return `${a.getUTCDate()}–${b.getUTCDate()} ${month(b)} ${year}`;
}

/** The anchor of a release on the page: "v2026-48". */
export const releaseId = (version: string) => "v" + version.replace(".", "-");

/** ISO 8601 year and week of a YYYY-MM-DD date, as "2026.48". */
export function isoWeek(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  const weekday = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}.${String(week).padStart(2, "0")}`;
}
