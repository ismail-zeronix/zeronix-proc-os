import { sql } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import type { Tx } from "@/lib/tx";
import { DEFAULT_HOURS, EARLY_REASONS, LATE_REASONS } from "@/lib/attendance";
import { DEFAULT_MARGIN_PCT, DEFAULT_TERMS, DEFAULT_VALID_DAYS, DEFAULT_VAT_PCT } from "@/lib/quotation";
import { TERMS_OPTIONS } from "@/lib/invoicing";
import { DEFAULT_REF_LABEL, GOODS_UNITS, SERVICE_UNITS } from "@/lib/items";
import { INDUSTRIES, LOST_REASONS, SOURCES } from "@/lib/sales";
import { UserError } from "@/lib/user-error";
import { DEFAULT_MESSAGES } from "@/lib/paper-message";
import { DEFAULT_QUOTE_EMAIL_BODY, DEFAULT_QUOTE_EMAIL_SUBJECT } from "@/lib/quote-email";
import { FEATURES, type FeatureKey } from "@/modules";
import { PRODUCT } from "@/lib/product";

export const SETTING_DEFAULTS = {
  /** Quotes: margin added on top of cost when a price is picked, how long a quote stays valid, VAT, terms, and our tax number. */
  quote_margin_pct: String(DEFAULT_MARGIN_PCT),
  quote_valid_days: String(DEFAULT_VALID_DAYS),
  quote_vat_pct: String(DEFAULT_VAT_PCT),
  quote_terms: DEFAULT_TERMS,
  quote_trn: "",
  /** Our name and address in Arabic, and the usual language of papers (lib/paper-words.ts): "en", "both", "ar". */
  company_ar: "",
  address_ar: "",
  paper_lang: "en",
  /** Email that carries a quote (Email button on the quote page); {placeholders} are filled in, see lib/quote-email.ts. */
  quote_email_subject: DEFAULT_QUOTE_EMAIL_SUBJECT,
  quote_email_body: DEFAULT_QUOTE_EMAIL_BODY,
  /** The messages around every other paper, and the WhatsApp text (lib/paper-message.ts). */
  ...DEFAULT_MESSAGES,
  /** Where answers to our emails go (empty = the person who sent it), and who always gets a blind copy. */
  mail_reply_to: "",
  mail_copy_to: "",
  /** Punch in / out: working window and fixed break (UAE time, HH:MM 24h), and weekly off days (0 = Sunday, comma separated). */
  work_start: DEFAULT_HOURS.start,
  work_end: DEFAULT_HOURS.end,
  work_break_start: DEFAULT_HOURS.breakStart,
  work_break_end: DEFAULT_HOURS.breakEnd,
  work_off_days: DEFAULT_HOURS.offDays,
  /** "on": people must punch in before they change anything. */
  work_must_punch: "off",
  /** Credit terms a new order starts with, in days (0 = cash / on delivery). */
  default_terms_days: "30",
  /** What the company calls the maker's code of a product (lib/items.ts REF_LABELS). */
  item_ref_label: DEFAULT_REF_LABEL,
  /** Days we usually get from suppliers: what a new bill starts with. */
  supplier_terms_days: "30",
  /** The company's own lists (JSON arrays of words), offered in the forms; what is saved on a record is the word itself. */
  "list.terms": JSON.stringify(TERMS_OPTIONS.map(String)),
  "list.units": JSON.stringify(GOODS_UNITS),
  "list.service_units": JSON.stringify(SERVICE_UNITS),
  "list.lead_sources": JSON.stringify(SOURCES),
  "list.lost_reasons": JSON.stringify(LOST_REASONS),
  "list.customer_industries": JSON.stringify(INDUSTRIES),
  "list.late_reasons": JSON.stringify(LATE_REASONS),
  "list.early_reasons": JSON.stringify(EARLY_REASONS),
  /** The set-up wizard's answers while it is not finished (lib/onboarding/draft.ts): JSON, "" once it is. */
  setup_draft: "",
  /** Look of the customer documents (lib/doc-style.ts): JSON {all, quote?}; "" = Classic in the brand colour. */
  doc_style: "",
  /** Notification rules (lib/notifications/rules.ts): JSON {ruleKey: {enabled, limit, warn, escalate}}; "{}" = the defaults. */
  notify_rules: "{}",
  /** Email everyone their open alerts each working morning ("on"), or only show them in the bell ("off"). */
  notify_digest_email: "on",
  /** UAE day the morning digests were last sent (so a restart never sends them twice). */
  notify_digest_day: "",
  notify_clear_day: "",
} as const;

/** The owner's switch for each feature (Settings › Features): "on" or "off", inside what the platform allows. */
type FeatureSwitch = `feature.${FeatureKey}`;
const FEATURE_SWITCHES = Object.fromEntries(FEATURES.map((f) => [`feature.${f.key}`, "on"])) as Record<FeatureSwitch, string>;

export type SettingKey = keyof typeof SETTING_DEFAULTS | FeatureSwitch;
export const ALL_DEFAULTS: Readonly<Record<SettingKey, string>> = { ...SETTING_DEFAULTS, ...FEATURE_SWITCHES };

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
  const rows = await db.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings);
  const out: Record<SettingKey, string> = { ...ALL_DEFAULTS };
  for (const r of rows) if (r.key in out) out[r.key as SettingKey] = r.value;
  return out;
}

/**
 * Every setting of the company, defaults filled in. Kept between requests (lib/org-config.ts); never change the object.
 * Keyed by the organisation even within a request: work inside runAsOrg() (the platform console, jobs) reads another
 * organisation than the signed-in user's, and the rows it reads are that organisation's (row-level security).
 */
const settingsOf = cache(async (orgId: number | null): Promise<Readonly<Record<SettingKey, string>>> => {
  if (!orgId) return readSettings();
  const { orgCached } = await orgConfig();
  const { orgPlan } = await import("@/lib/access/plan");
  const [own, { locks }] = await Promise.all([orgCached(orgId, "settings", readSettings), orgPlan(orgId)]);
  // a value the platform fixed counts, whatever the company saved before
  const fixed = Object.entries(locks).filter(([k, l]) => l.value !== undefined && k in own);
  return fixed.length ? { ...own, ...Object.fromEntries(fixed.map(([k, l]) => [k, l.value!])) } : own;
});
const settingsMap = async () => settingsOf(await configOrg());

export async function getSetting(key: SettingKey): Promise<string> {
  return (await settingsMap())[key];
}

export async function getSettings(): Promise<Record<SettingKey, string>> {
  return { ...(await settingsMap()) };
}

/** Saves one setting of the current company. Refused when the platform fixed it. */
export async function setSetting(key: SettingKey, value: string, by: number | null = null) {
  await setSettings({ [key]: value }, by);
}

/** Saves several settings together. Refused when the platform fixed or hid one of them, also when the server is called directly. */
export async function setSettings(values: Partial<Record<SettingKey, string>>, by: number | null = null, tx?: Tx): Promise<void> {
  const entries = Object.entries(values) as [SettingKey, string][];
  if (!entries.length) return;
  const orgId = await configOrg();
  if (orgId) {
    const { locks } = await (await import("@/lib/access/plan")).orgPlan(orgId);
    if (entries.some(([k]) => locks[k])) throw new UserError(`This setting is fixed by ${PRODUCT.name}.`);
  }
  await (tx ?? db)
    .insert(schema.settings)
    .values(entries.map(([key, value]) => ({ key, value, updatedBy: by })))
    .onConflictDoUpdate({ target: [schema.settings.organizationId, schema.settings.key], set: { value: sql`excluded.value`, updatedAt: new Date(), updatedBy: by } });
  await settingsChanged(tx);
}

/** Call after writing the settings table directly (with `tx`, inside that transaction). */
export async function settingsChanged(tx?: Tx): Promise<void> {
  const orgId = await configOrg();
  if (orgId) await (await orgConfig()).configChanged(orgId, "settings", tx);
}
