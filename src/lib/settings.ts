import { cache } from "react";
import { db, schema } from "@/db";
import type { Tx } from "@/lib/tx";
import { DEFAULT_HOURS } from "@/lib/attendance";
import { DEFAULT_MARGIN_PCT, DEFAULT_TERMS, DEFAULT_VALID_DAYS, DEFAULT_VAT_PCT } from "@/lib/quotation";
import { DEFAULT_INVOICE_NOTES, DEFAULT_INVOICE_TERMS } from "@/lib/invoicing";
import { DEFAULT_QUOTE_EMAIL_BODY, DEFAULT_QUOTE_EMAIL_SUBJECT } from "@/lib/quote-email";

export const SETTING_DEFAULTS = {
  stale_days: "14",
  /** AED per 1 USD. The dirham is pegged at 3.6725; change it only if you price on a different rate. */
  fx_usd: "3.6725",
  /** Quotes: margin added on top of cost when a price is picked, how long a quote stays valid, VAT, terms, and our tax number. */
  quote_margin_pct: String(DEFAULT_MARGIN_PCT),
  quote_valid_days: String(DEFAULT_VALID_DAYS),
  quote_vat_pct: String(DEFAULT_VAT_PCT),
  quote_terms: DEFAULT_TERMS,
  quote_trn: "",
  /** Email that carries a quote (Email button on the quote page); {placeholders} are filled in, see lib/quote-email.ts. */
  quote_email_subject: DEFAULT_QUOTE_EMAIL_SUBJECT,
  quote_email_body: DEFAULT_QUOTE_EMAIL_BODY,
  /** Punch in / out: working window and fixed break (UAE time, HH:MM 24h), and weekly off days (0 = Sunday, comma separated). */
  work_start: DEFAULT_HOURS.start,
  work_end: DEFAULT_HOURS.end,
  work_break_start: DEFAULT_HOURS.breakStart,
  work_break_end: DEFAULT_HOURS.breakEnd,
  work_off_days: DEFAULT_HOURS.offDays,
  /** Punch in up to this many minutes after the start and it still counts as on time (0-120). */
  work_grace_minutes: "15",
  /** Sales routine team targets (lib/routine.ts): JSON {callsDay, prospectsDay, leadsWeek, quotesWeek}; "{}" = the defaults. */
  sales_targets: "{}",
  /** Sales routine: ask each salesman "what have you done?" every this many working minutes while punched in (0 = never). */
  checkin_minutes: "120",
  /** Tax invoices: prefix + running number, padded to this many digits (INV-00124). Set the next number to continue an older series. */
  invoice_prefix: "INV-",
  invoice_next_number: "1",
  invoice_digits: "5",
  /** Printed under the totals of a new invoice (changeable on each one): a note, and terms one per line. */
  invoice_notes: DEFAULT_INVOICE_NOTES,
  invoice_terms: DEFAULT_INVOICE_TERMS,
  /** The quote / order / invoice / bill screen (lib/doc-editor-settings.ts): JSON; "{}" = the defaults. */
  doc_editor: "{}",
  /** Receipts: prefix + running number (ZRNX-RCPT-117244). An empty prefix keeps the yearly ZRV-2026-0001 series. */
  receipt_prefix: "",
  receipt_next_number: "1",
  receipt_digits: "6",
  /** Credit terms a new order starts with, in days (0 = cash / on delivery). */
  default_terms_days: "30",
  /** Printed on invoices so customers know where to pay. */
  bank_name: "",
  bank_account_name: "",
  bank_account_number: "",
  bank_iban: "",
  bank_swift: "",
  /** Look of the customer documents (lib/doc-style.ts): JSON {all, quote?}; "" = Classic in the brand colour. */
  doc_style: "",
  /** Website chat: ring the sales team for every visitor who lands on the site ("visitors"), or only once they send the lead form ("leads"). */
  webchat_ring: "visitors",
  /** Website chat: the lead form one question at a time ("steps") or all fields at once ("form"). */
  webchat_form_style: "steps",
  /** Notification rules (lib/notifications/rules.ts): JSON {ruleKey: {enabled, limit, warn, escalate}}; "{}" = the defaults. */
  notify_rules: "{}",
  /** Id of the connected mailbox (mail_accounts) that sends the morning digests; empty = no digest emails. */
  notify_digest_from: "",
  /** UAE day the morning digests were last sent (so a restart never sends them twice). */
  notify_digest_day: "",
  /** UAE day the evening team-day email (sales routine) was last sent. */
  notify_team_day: "",
  /** Newsletter: the same address is not mailed a newsletter again within this many days (0 = no cool-off). */
  newsletter_cooloff_days: "7",
  /** Strategy: a founder with more focus initiatives than this in one quarter gets a warning (lib/strategy/focus.ts). */
  strategy_focus_limit: "5",
  /** Strategy: role keys of imported plans mapped to founders, JSON {roleKey: userId | null}; null = vacant. */
  strategy_roles: "{}",
  /** Strategy › Business pulse: monthly sales target before VAT, in AED; empty = not set. */
  strategy_sales_target: "",
  /** Strategy › Business pulse: invoice lines whose description contains this word are Eazytime (billed yearly). */
  strategy_eazytime_match: "eazytime",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

// The cache and the organisation are loaded when first used, so modules that only need SETTING_DEFAULTS (parsers,
// pure helpers and their tests) do not pull server-only code in.
const orgConfig = () => import("@/lib/org-config");

/** The organisation whose settings these are, or null where there is none (a public page in the SaaS install). */
export async function configOrg(): Promise<number | null> {
  try {
    const { currentOrgId } = await import("@/lib/org");
    return await currentOrgId();
  } catch {
    return null;
  }
}

async function readSettings(): Promise<Record<SettingKey, string>> {
  const rows = await db.select().from(schema.settings);
  const out = { ...SETTING_DEFAULTS } as Record<SettingKey, string>;
  for (const r of rows) if (r.key in out) out[r.key as SettingKey] = r.value;
  return out;
}

/**
 * Every setting of the company, defaults filled in. Kept between requests (lib/org-config.ts); never change the object.
 * Keyed by the organisation even within a request: work inside runAsOrg() (the platform console, jobs) reads another
 * organisation than the signed-in user's, and the rows it reads are that organisation's (row-level security).
 */
const settingsOf = cache(async (orgId: number | null): Promise<Readonly<Record<SettingKey, string>>> => (orgId ? (await orgConfig()).orgCached(orgId, "settings", readSettings) : readSettings()));
const settingsMap = async () => settingsOf(await configOrg());

export async function getSetting(key: SettingKey): Promise<string> {
  return (await settingsMap())[key];
}

export async function getSettings(): Promise<Record<SettingKey, string>> {
  return { ...(await settingsMap()) };
}

export async function setSetting(key: SettingKey, value: string) {
  await db
    .insert(schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  await settingsChanged();
}

/** Call after writing the settings table directly (with `tx`, inside that transaction). */
export async function settingsChanged(tx?: Tx): Promise<void> {
  const orgId = await configOrg();
  if (orgId) await (await orgConfig()).configChanged(orgId, "settings", tx);
}
