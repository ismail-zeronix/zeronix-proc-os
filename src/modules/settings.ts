import { BellRing, BookOpen, Building2, CalendarClock, ChartGantt, CreditCard, Hash, History, MessageSquareText, Package, Palette, Percent, ShoppingBag, Target, ToggleRight, Truck, UsersRound, type LucideIcon } from "lucide-react";
import { REF_LABELS } from "@/lib/items";
import { PAPER_LANGS } from "@/lib/paper-words";
import type { FeatureKey, Right } from "./index";
import type { Holds } from "./menu";

/**
 * Every setting of a company, described once. The settings screen, its search, the check on the server, the locks and the
 * platform console are all drawn from this list, so a new setting is one new entry here (and the code that reads it).
 *
 * `key` says where it is kept: "brand.x" in the company's profile, "org.x" on the company itself, "books.x" with its
 * books, and everything else in the settings table (lib/settings.ts). lib/settings/values.ts reads and writes all four.
 */
export type SettingType = "text" | "textarea" | "number" | "time" | "color" | "choice" | "switch" | "list" | "days" | "date";
export type SettingValue = string | number | boolean | string[];

export interface SettingDef {
  key: string;
  label: string;
  hint?: string;
  type: SettingType;
  /** choice: the answers to pick from. Left out: the server fills them in (the regions of the country). */
  options?: readonly { value: string; label: string }[];
  /** number: what is counted ("days", "%"), and its limits. */
  unit?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  /** Cannot be left empty. */
  required?: boolean;
  placeholder?: string;
  feature?: FeatureKey;
  /** Who may change it, when that is not the page's own right. */
  right?: Right;
  /** Only shown to someone who has this right: VAT questions are not asked of a company that is not registered. */
  needs?: Right;
  /** Other words people search for. */
  words?: string;
  /** Typed from the right: an answer in Arabic. */
  rtl?: boolean;
}

/** Parts of the screen that are more than a row: each is a component of its own (app/(app)/settings/parts). */
export type PartKey = "country" | "images" | "features" | "people" | "roles" | "support" | "paper" | "numbers" | "signature" | "taxCodes" | "stockStart" | "lockDate" | "banks" | "posting" | "opening" | "projectTypes" | "alerts" | "plan" | "data" | "history";

export interface SettingsCard {
  key: string;
  title?: string;
  hint?: string;
  settings?: readonly SettingDef[];
  part?: PartKey;
  feature?: FeatureKey;
  needs?: Right;
  words?: string;
  /** About how many rows it is tall, so two columns come out even. */
  size?: number;
}

export interface SettingsPage {
  key: string;
  group: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Who finds it in the list. */
  see: readonly Right[];
  /** Who may change it. */
  edit: Right;
  feature?: FeatureKey;
  words?: string;
  cards: readonly SettingsCard[];
  /** One column over the whole width (a table, the paper beside its design). */
  wide?: boolean;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((label, i) => ({ value: String(i + 1), label }));
/** What can be filled in in the messages that carry papers (lib/paper-message.ts). */
const PAPER_WORDS = "Words in { } are filled in: {contact} {first_name} {customer} {number} {total} {balance} {due_date} {date} {my_name} {our_company}";
const list = (key: string, label: string, extra: Partial<SettingDef> = {}): SettingDef => ({ key, label, type: "list", ...extra });

export const SETTINGS: readonly SettingsPage[] = [
  {
    key: "company",
    group: "Business",
    label: "Company",
    hint: "Who you are. This is printed on your papers.",
    icon: Building2,
    see: ["settings.see"],
    edit: "settings.edit",
    cards: [
      {
        key: "details",
        title: "Company details",
        settings: [
          { key: "brand.company", label: "Legal name", hint: "As on your licence. Printed on every paper", type: "text", required: true, maxLength: 120, words: "company name" },
          { key: "company_ar", label: "Legal name in Arabic", hint: "Printed on papers that carry Arabic", type: "text", maxLength: 160, rtl: true, words: "arabic company name" },
          { key: "org.name", label: "Short name", hint: "Shown in the menu here", type: "text", required: true, maxLength: 80 },
          { key: "brand.tradeLicense", label: "Trade licence or CR number", type: "text", maxLength: 60, words: "licence registration cr" },
          { key: "brand.address", label: "Address", type: "textarea", maxLength: 300 },
          { key: "address_ar", label: "Address in Arabic", type: "textarea", maxLength: 300, rtl: true },
          { key: "brand.mainPhone", label: "Phone numbers", hint: "Several: separate them with commas", type: "text", maxLength: 120, words: "telephone mobile" },
          { key: "brand.docEmail", label: "Email", type: "text", maxLength: 200 },
          { key: "brand.website", label: "Website", type: "text", maxLength: 200 },
          { key: "brand.tagline", label: "Line under the name", hint: "For example what you sell", type: "text", maxLength: 120, words: "tagline slogan" },
        ],
      },
      { key: "country", title: "Country and currency", part: "country", size: 3, words: "country currency aed omr dirham rial time zone" },
      {
        key: "images",
        title: "On your papers and emails",
        settings: [{ key: "brand.color", label: "Main colour", hint: "The app itself keeps its own colours and logo", type: "color", words: "brand colour color" }],
        part: "images",
        size: 7,
        words: "logo signature stamp picture image",
      },
    ],
  },
  {
    key: "tax",
    group: "Business",
    label: "Tax",
    hint: "Your VAT registration and returns. Not registered? Leave the date empty.",
    icon: Percent,
    see: ["settings.see", "books.edit"],
    edit: "settings.edit",
    cards: [
      {
        key: "vat",
        title: "VAT",
        settings: [
          { key: "org.vatFrom", label: "Registered for VAT from", hint: "Empty: not registered. Invoices then carry no VAT, and VAT you pay is part of the cost. What was issued before this day never changes", type: "date", words: "vat registration registered not registered effective date" },
          { key: "quote_trn", label: "Tax number", hint: "TRN in the UAE, VATIN in Oman: printed on every tax invoice, which cannot be issued without it", type: "text", maxLength: 30, words: "vat trn vatin registration" }, // country-ok
          { key: "org.emirate", label: "Emirate or governorate", hint: "Where the company is based; the UAE return reports sales by emirate", type: "choice" }, // country-ok
          { key: "books.vatPeriodMonths", label: "VAT return", type: "choice", options: [{ value: "3", label: "Every 3 months" }, { value: "1", label: "Every month" }], right: "books.edit", needs: "vat.see", words: "vat period quarter" },
          { key: "books.vatPeriodStartMonth", label: "A return starts in", type: "choice", options: MONTHS, right: "books.edit", needs: "vat.see" },
          { key: "quote_vat_pct", label: "Usual VAT on a new document", type: "number", unit: "%", min: 0, max: 30, needs: "vat.see" },
        ],
      },
      { key: "codes", title: "Tax codes", hint: "What a line of a document can carry, and the boxes of the return it goes to", part: "taxCodes", size: 9, needs: "vat.see", words: "vat zero rated exempt reverse charge" },
    ],
  },
  { key: "features", group: "Business", label: "Features", hint: "Switch on only what you use. The rest stays out of your way.", icon: ToggleRight, see: ["settings.see"], edit: "settings.edit", wide: true, words: "apps modules switch stock serial numbers delivery orders margin crm projects tasks files chat attendance", cards: [{ key: "features", part: "features" }] },
  {
    key: "people",
    group: "Business",
    label: "People and roles",
    hint: "Who works here and what they may do.",
    icon: UsersRound,
    see: ["people.see"],
    edit: "people.edit",
    words: "users staff team invite password permission salesperson",
    cards: [
      { key: "people", part: "people", size: 8 },
      { key: "roles", part: "roles", size: 7 },
      { key: "support", part: "support", size: 2, words: "support visit platform" },
    ],
  },
  { key: "paper", group: "Documents", label: "Paper design", hint: "How your quotes, invoices and other papers look.", icon: Palette, see: ["settings.see"], edit: "settings.edit", wide: true, words: "template colour font header logo size table lines total amount in words bank details footer classic bold minimal", cards: [{ key: "language", settings: [{ key: "paper_lang", label: "Language of papers", hint: "A customer can have their own, on their contact", type: "choice", options: PAPER_LANGS, words: "arabic english bilingual language" }] }, { key: "paper", part: "paper" }] },
  { key: "numbers", group: "Documents", label: "Numbers", hint: "Changes apply from the next document. Papers already issued keep their number.", icon: Hash, see: ["settings.see"], edit: "settings.edit", wide: true, words: "prefix digits next number restart yearly invoice quote order receipt bill series", cards: [{ key: "numbers", part: "numbers" }] },
  {
    key: "texts",
    group: "Documents",
    label: "Texts and email",
    hint: "The words on your papers and in your emails.",
    icon: MessageSquareText,
    see: ["settings.see"],
    edit: "settings.edit",
    cards: [
      {
        key: "quotes",
        title: "Quotes",
        settings: [
          { key: "quote_terms", label: "Terms on a new quote", hint: "One on each line", type: "textarea", maxLength: 2000 },
          { key: "quote_email_subject", label: "Subject of the email", type: "text", required: true, maxLength: 300 },
          { key: "quote_email_body", label: "The email that carries a quote", hint: "Words in { } are filled in: {first_name} {customer} {quote_number} {total} {valid_until} {items} {my_name} {our_company}", type: "textarea", required: true, maxLength: 5000, words: "template message" },
        ],
      },
      {
        key: "mail_invoice",
        title: "Invoices",
        settings: [
          { key: "email_invoice_subject", label: "Subject of the email", type: "text", required: true, maxLength: 300 },
          { key: "email_invoice_body", label: "The email that carries an invoice", hint: PAPER_WORDS, type: "textarea", required: true, maxLength: 5000, words: "template message email" },
        ],
      },
      {
        key: "mail_reminder",
        title: "Reminders to pay",
        settings: [
          { key: "email_reminder_subject", label: "Subject of the email", type: "text", required: true, maxLength: 300 },
          { key: "email_reminder_body", label: "Offered first when an invoice is late", hint: PAPER_WORDS, type: "textarea", required: true, maxLength: 5000, words: "template message email" },
        ],
      },
      {
        key: "mail_receipt",
        title: "Receipts",
        settings: [
          { key: "email_receipt_subject", label: "Subject of the email", type: "text", required: true, maxLength: 300 },
          { key: "email_receipt_body", label: "The email that carries a receipt", hint: PAPER_WORDS, type: "textarea", required: true, maxLength: 5000, words: "template message email" },
        ],
      },
      {
        key: "mail_statement",
        title: "Statements of account",
        settings: [
          { key: "email_statement_subject", label: "Subject of the email", type: "text", required: true, maxLength: 300 },
          { key: "email_statement_body", label: "The email that carries a statement", hint: PAPER_WORDS, type: "textarea", required: true, maxLength: 5000, words: "template message email" },
        ],
      },
      {
        key: "mail_other",
        title: "Other papers",
        settings: [
          { key: "email_other_subject", label: "Subject of the email", type: "text", required: true, maxLength: 300 },
          { key: "email_other_body", label: "Credit and debit notes, orders, delivery notes, refunds", hint: PAPER_WORDS.replace("{contact}", "{contact} {paper}"), type: "textarea", required: true, maxLength: 5000, words: "template message email" },
        ],
      },
      { key: "whatsapp", title: "WhatsApp", settings: [{ key: "whatsapp_text", label: "The text that goes with any paper", hint: PAPER_WORDS.replace("{contact}", "{contact} {paper}"), type: "textarea", required: true, maxLength: 2000, words: "share message" }] },
      {
        key: "replies",
        title: "Where answers go",
        settings: [
          { key: "mail_reply_to", label: "Answers to your emails go to", hint: "Empty: to the person who sent it", type: "text", maxLength: 254, placeholder: "accounts@example.com", words: "reply address" },
          { key: "mail_copy_to", label: "A copy of every email goes to", hint: "The customer does not see it", type: "text", maxLength: 254, placeholder: "records@example.com", words: "bcc blind copy" },
        ],
      },
      { key: "signature", title: "Email signature", hint: "Added under every email you send from here. Each person's name and phone come from their own page.", part: "signature", size: 10, words: "signature footer confidential notice" },
    ],
  },
  {
    key: "sales",
    group: "How you work",
    label: "Sales",
    hint: "What a new quote, order or invoice starts with.",
    icon: ShoppingBag,
    see: ["settings.see"],
    edit: "settings.edit",
    cards: [
      {
        key: "new",
        title: "New documents",
        settings: [
          { key: "quote_valid_days", label: "A quote is valid for", type: "number", unit: "days", min: 1, max: 180 },
          { key: "quote_margin_pct", label: "Usual profit on cost", hint: "The price we suggest", type: "number", unit: "%", min: 0, max: 300, feature: "margin", words: "margin markup" },
          { key: "default_terms_days", label: "Customers pay within", hint: "0 is cash on delivery", type: "number", unit: "days", min: 0, max: 365, words: "credit terms due days payment terms" },
          list("list.terms", "Other choices of days", { hint: "Offered when you make an invoice", words: "credit terms" }),
        ],
      },
    ],
  },
  {
    key: "purchases",
    group: "How you work",
    label: "Purchases",
    hint: "Bills and expenses.",
    icon: Truck,
    see: ["settings.see", "books.edit"],
    edit: "books.edit",
    cards: [
      {
        key: "bills",
        title: "Bills",
        settings: [
          { key: "supplier_terms_days", label: "We pay suppliers within", hint: "0 is at once", type: "number", unit: "days", min: 0, max: 365, words: "credit terms due days" },
        ],
      },
    ],
  },
  {
    key: "items",
    group: "How you work",
    label: "Items and stock",
    hint: "What you sell and how you count it.",
    icon: Package,
    see: ["settings.see", "books.edit"],
    edit: "settings.edit",
    words: "products inventory",
    cards: [
      {
        key: "items",
        title: "Items",
        settings: [
          list("list.units", "Units of goods", { words: "piece box carton" }),
          list("list.service_units", "Units of services", { words: "hour day job" }),
          { key: "item_ref_label", label: "The maker's code is called", hint: "Asked for every product, so the same product is never added twice", type: "choice", options: REF_LABELS.map((l) => ({ value: l, label: l })), words: "part number model style code article sku mpn duplicate" },
        ],
      },
      {
        key: "stock",
        title: "How you sell",
        feature: "stock",
        settings: [
          {
            key: "books.negativeStock",
            label: "Invoices",
            hint: "Before buying: the invoice can go out first; each line not in stock then waits for the supplier's bill, which books its cost",
            type: "choice",
            options: [
              { value: "block", label: "From stock only" },
              { value: "allow", label: "Before buying (back-to-back, order to buy)" },
            ],
            words: "negative stock oversell back to back order to buy sell first drop ship",
          },
        ],
      },
      { key: "start", title: "Day stock starts", feature: "stock", part: "stockStart", size: 5, words: "opening stock count" },
    ],
  },
  {
    key: "accounting",
    group: "How you work",
    label: "Accounting",
    hint: "Your year, your banks and closed periods.",
    icon: BookOpen,
    see: ["books.edit"],
    edit: "books.edit",
    cards: [
      { key: "year", title: "Books", settings: [{ key: "org.fiscalYearStartMonth", label: "Financial year starts in", type: "choice", options: MONTHS, words: "fiscal year" }] },
      { key: "lock", title: "Closed periods", hint: "Nothing can be posted up to this day, by anyone", part: "lockDate", size: 4, words: "lock date close month reopen" },
      { key: "banks", title: "Bank and cash", hint: "Where money is kept", part: "banks", size: 6, words: "bank account iban cash box petty cash card" },
      { key: "opening", title: "Start of the books", part: "opening", size: 4, words: "opening balances trial balance cut-over import bring in customers suppliers items excel csv zoho quickbooks tally" },
      { key: "posting", title: "Posting accounts", hint: "Where sales and each kind of expense are booked. Changes count for new documents only.", part: "posting", size: 10, words: "chart of accounts default accounts" },
    ],
  },
  {
    key: "crm",
    group: "How you work",
    label: "CRM",
    hint: "How you follow up.",
    icon: Target,
    see: ["settings.see"],
    edit: "settings.edit",
    feature: "crm",
    cards: [
      {
        key: "lists",
        title: "Your lists",
        settings: [list("list.lead_sources", "Where leads come from", { words: "source" }), list("list.lost_reasons", "Why a deal was lost"), list("list.customer_industries", "What customers do", { words: "industry sector" })],
      },
    ],
  },
  { key: "projects", group: "How you work", label: "Projects", hint: "Kinds of jobs and their steps.", icon: ChartGantt, see: ["settings.see"], edit: "settings.edit", feature: "projects", wide: true, cards: [{ key: "types", part: "projectTypes", words: "project types sections checklist task template" }] },
  {
    key: "attendance",
    group: "How you work",
    label: "Attendance",
    hint: "Working hours and clocking in.",
    icon: CalendarClock,
    see: ["settings.see"],
    edit: "settings.edit",
    feature: "attendance",
    cards: [
      {
        key: "hours",
        title: "Working day",
        settings: [
          { key: "work_start", label: "Work starts", type: "time", words: "hours" },
          { key: "work_end", label: "Work ends", type: "time" },
          { key: "work_break_start", label: "Break starts", type: "time" },
          { key: "work_break_end", label: "Break ends", type: "time" },
          { key: "work_off_days", label: "Days off", type: "days", words: "weekend friday saturday sunday" },
        ],
      },
      {
        key: "clock",
        title: "Clocking in",
        settings: [
          { key: "work_must_punch", label: "People must clock in before they change anything", type: "switch", words: "punch" },
          list("list.late_reasons", "Reasons for coming late"),
          list("list.early_reasons", "Reasons for leaving early"),
        ],
      },
    ],
  },
  {
    key: "alerts",
    group: "How you work",
    label: "Alerts",
    hint: "What the app tells you about, and when.",
    icon: BellRing,
    see: ["settings.see"],
    edit: "settings.edit",
    wide: true,
    words: "notifications reminders bell late due",
    cards: [
      { key: "email", settings: [{ key: "notify_digest_email", label: "Morning email", hint: "Each person gets their own open alerts at the start of a working day", type: "switch", words: "digest" }] },
      { key: "rules", part: "alerts" },
    ],
  },
  {
    key: "plan",
    group: "Account",
    label: "Plan and data",
    hint: "Your package, your data, and leaving.",
    icon: CreditCard,
    see: ["plan.manage"],
    edit: "plan.manage",
    words: "package price users storage subscription",
    cards: [
      { key: "plan", part: "plan", size: 4 },
      { key: "data", title: "Your data", part: "data", size: 4, words: "download export backup hand over owner close delete account" },
    ],
  },
  {
    key: "history",
    group: "Account",
    label: "History",
    hint: "Who changed what, and when.",
    icon: History,
    see: ["history.see"],
    edit: "history.see",
    wide: true,
    words: "audit log errors changes",
    cards: [{ key: "history", part: "history" }],
  },
];

/* ---------- who sees what ---------- */

const works = (h: Holds, f?: FeatureKey) => !f || h.features.has(f);
const asked = (h: Holds, r?: Right) => !r || h.rights.has(r);

/** The pages this person finds, with only the cards and settings of features that work, and without what the platform hides. */
export function settingsFor(h: Holds, hidden: ReadonlySet<string> = new Set()): SettingsPage[] {
  return SETTINGS.filter((p) => works(h, p.feature) && p.see.some((r) => h.rights.has(r)))
    .map((p) => ({
      ...p,
      cards: p.cards.flatMap((c): SettingsCard[] => {
        if (!works(h, c.feature) || !asked(h, c.needs)) return [];
        if (!c.settings) return [c];
        const settings = c.settings.filter((s) => works(h, s.feature) && asked(h, s.needs) && !hidden.has(s.key));
        return settings.length || c.part ? [{ ...c, settings }] : [];
      }),
    }))
    .filter((p) => p.cards.length);
}

const byKey = new Map(SETTINGS.flatMap((p) => p.cards.flatMap((c) => (c.settings ?? []).map((s) => [s.key, { def: s, page: p, card: c }] as const))));
export const settingByKey = (key: string) => byKey.get(key);
export const ALL_SETTINGS = [...byKey.values()];

/** The right that changes this setting. */
export const rightFor = (key: string): Right | undefined => {
  const s = byKey.get(key);
  return s && (s.def.right ?? s.page.edit);
};

/* ---------- between the screen and the database, where everything is text ---------- */

export function fromText(def: Pick<SettingDef, "type">, text: string): SettingValue {
  if (def.type === "switch") return text === "on";
  if (def.type === "list") return parseList(text);
  if (def.type === "days") return text.split(",").filter(Boolean);
  return text;
}

export function toText(def: Pick<SettingDef, "type">, value: SettingValue): string {
  if (def.type === "switch") return value ? "on" : "off";
  if (def.type === "list") {
    const words = new Map<string, string>();
    for (const v of value as string[]) if (!words.has(v.trim().toLowerCase())) words.set(v.trim().toLowerCase(), v.trim());
    return JSON.stringify([...words.values()]);
  }
  if (def.type === "color") return String(value).trim().toLowerCase();
  if (def.type === "days") return [...new Set(value as string[])].sort().join(",");
  return String(value).trim();
}

/** A list as it is kept: a JSON array of words. Anything else is an empty list. */
export function parseList(text: string): string[] {
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** What is wrong with an answer, in words for the person who typed it; null when it is fine. */
export function settingProblem(def: SettingDef, value: SettingValue): string | null {
  const t = def.type;
  if (t === "switch") return typeof value === "boolean" ? null : `${def.label}: on or off.`;
  if (t === "list") {
    if (!Array.isArray(value)) return `${def.label}: a list is needed.`;
    if (value.length > 60) return `${def.label}: 60 are the most.`;
    if (value.some((v) => typeof v !== "string" || !v.trim() || v.length > 60)) return `${def.label}: each one needs 1 to 60 letters.`;
    if (def.key === "list.terms" && value.some((v) => !/^\d{1,3}$/.test(v))) return `${def.label}: whole numbers of days.`;
    return value.length ? null : `${def.label}: keep at least one.`;
  }
  if (t === "days") return Array.isArray(value) && value.every((v) => /^[0-6]$/.test(v)) && value.length < 7 ? null : `${def.label}: leave at least one working day.`;
  const text = String(value).trim();
  if (t === "number") {
    const n = Number(text);
    if (!text || !Number.isFinite(n)) return `${def.label}: type a number.`;
    if (def.unit === "days" && !Number.isInteger(n)) return `${def.label}: whole days only.`;
    if (def.min !== undefined && n < def.min) return `${def.label}: ${def.min} is the least.`;
    if (def.max !== undefined && n > def.max) return `${def.label}: ${def.max} is the most.`;
    return null;
  }
  if (t === "color") return /^#[0-9a-f]{6}$/i.test(text) ? null : `${def.label}: a colour looks like #2a78d6.`;
  if (t === "date") return !text || /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text) ? null : `${def.label}: use a date.`;
  if (t === "time") return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? null : `${def.label}: use a time such as 08:30.`;
  if (t === "choice") return !def.options || def.options.some((o) => o.value === text) ? null : `${def.label}: choose one of the answers.`;
  if (def.required && !text) return `${def.label} cannot be empty.`;
  if (def.maxLength && text.length > def.maxLength) return `${def.label}: ${def.maxLength} letters are the most.`;
  return null;
}
