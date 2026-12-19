import "server-only";
import { eq, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { orgPlan } from "@/lib/access/plan";
import type { Access } from "@/lib/auth/session";
import { getBrandRow } from "@/lib/brand";
import { ledgerInUse } from "@/lib/ledger/documents";
import { ensureLedger } from "@/lib/ledger/setup";
import { configChanged } from "@/lib/org-config";
import { bookOf, orgProfile, withOrg } from "@/lib/org";
import { PRODUCT } from "@/lib/product";
import { longDay } from "@/lib/quotation";
import { isEmail } from "@/lib/recipients";
import { trnProblem } from "@/lib/sales";
import { countryPack } from "@/lib/countries";
import { ALL_DEFAULTS, getSettings, setSettings, type SettingKey } from "@/lib/settings";
import { DEFAULT_BRAND } from "@/lib/signature";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { ALL_SETTINGS, fromText, settingByKey, settingProblem, toText, type SettingDef, type SettingsPage, type SettingValue } from "@/modules/settings";

/**
 * Reading and writing every setting of the list in src/modules/settings.ts, whatever table it is kept in. The screen
 * shows what this returns, and one function saves, so the checks (right, platform lock, what is a valid answer) are the
 * same for all of them, also when the server is called directly.
 */

type Texts = Record<string, string>;

const BRAND = ["company", "tradeLicense", "address", "mainPhone", "docEmail", "website", "tagline", "color"] as const;

/** The choices that depend on the company's country. */
const choices = (key: string, country: string): { value: string; label: string }[] | undefined =>
  key === "org.emirate" ? countryPack(country).regions.map((r) => ({ value: r.key, label: r.name })) : undefined;

const defOf = (key: string, country: string): SettingDef => {
  const d = settingByKey(key)!.def;
  return { ...d, options: d.options ?? choices(key, country) };
};

/** Every setting of the company as text, by key. */
async function readAll(orgId: number): Promise<Texts> {
  const [own, brand, org, [books]] = await Promise.all([
    getSettings(),
    getBrandRow(),
    orgProfile(orgId),
    db.select().from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId)),
  ]);
  return {
    ...own,
    ...Object.fromEntries(BRAND.map((k) => [`brand.${k}`, brand?.[k] ?? (k === "color" ? DEFAULT_BRAND.color : "")])),
    "org.name": org.name,
    "org.emirate": org.emirate,
    "org.vatFrom": org.vatFrom ?? "",
    "org.fiscalYearStartMonth": String(org.fiscalYearStartMonth),
    "books.vatPeriodMonths": String(books?.vatPeriodMonths ?? 3),
    "books.vatPeriodStartMonth": String(books?.vatPeriodStartMonth ?? 1),
    "books.negativeStock": books?.negativeStock ?? "block",
  };
}

const booksInUse = cache((orgId: number) => withOrg(orgId, (tx) => ledgerInUse(tx, orgId)));

/** One setting as the screen draws it. */
export interface Shown {
  value: SettingValue;
  /** Cannot be changed by this person: why, and who can. */
  lock?: string;
  options?: { value: string; label: string }[];
}
export interface LastChange {
  by: string;
  at: string;
}

/** The answers of one page, why some are fixed, and who changed each card last. */
export async function pageValues(page: SettingsPage, access: Access): Promise<{ values: Record<string, Shown>; changed: Record<string, LastChange> }> {
  const defs = page.cards.flatMap((c) => c.settings ?? []);
  if (!defs.length) return { values: {}, changed: {} };
  const [all, { locks }, last, { country }] = await Promise.all([readAll(access.orgId), orgPlan(access.orgId), lastChanges(defs.map((d) => d.key)), orgProfile(access.orgId)]);
  const values: Record<string, Shown> = {};
  for (const d of defs) {
    const right = d.right ?? page.edit;
    const fixed = d.key === "org.fiscalYearStartMonth" && (await booksInUse(access.orgId));
    const lock = locks[d.key]
      ? `Set by ${PRODUCT.name}`
      : fixed
        ? "Fixed: the books already hold entries, which are numbered and reported by it"
        : access.rights.has(right)
          ? undefined
          : right === "books.edit"
            ? "The owner, an admin or the accountant can change this"
            : "The owner or an admin can change this";
    const options = choices(d.key, country);
    values[d.key] = { value: fromText(d, all[d.key] ?? ""), ...(lock ? { lock } : {}), ...(options ? { options } : {}) };
  }
  const changed: Record<string, LastChange> = {};
  for (const c of page.cards) {
    const mine = (c.settings ?? []).flatMap((s) => last.get(s.key) ?? []).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (mine) changed[c.key] = mine;
  }
  return { values, changed };
}

async function lastChanges(keys: string[]): Promise<Map<string, LastChange>> {
  const list = sql.join(keys.map((k) => sql`${k}`), sql`, `);
  const r = await db.execute<{ key: string; at: string; by: string }>(sql`
    SELECT DISTINCT ON (k.key) k.key, a.at::text AS at, coalesce(u.name, '') AS by
    FROM audit_log a CROSS JOIN LATERAL jsonb_object_keys(a.after) AS k(key) LEFT JOIN users u ON u.id = a.user_id
    WHERE a.entity = 'setting' AND k.key IN (${list})
    ORDER BY k.key, a.at DESC`);
  return new Map(r.rows.map((x) => [x.key, { by: x.by, at: new Date(x.at).toISOString() }]));
}

/** Rules about more than one answer, or about the books. `all` already holds the new answers. */
async function rules(tx: Tx, orgId: number, next: Texts, all: Texts): Promise<void> {
  const changed = (...keys: string[]) => keys.some((k) => k in next);
  if (next.quote_trn) {
    const bad = trnProblem(next.quote_trn, bookOf(await orgProfile(orgId)));
    if (bad) throw new UserError(bad);
  }
  if ("org.vatFrom" in next) await vatFromRules(tx, orgId, next["org.vatFrom"]);
  if (next["brand.docEmail"] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next["brand.docEmail"])) throw new UserError("That email address does not look right.");
  for (const k of ["mail_reply_to", "mail_copy_to"]) if (next[k] && !isEmail(next[k])) throw new UserError("That email address does not look right. One address only.");
  if (changed("work_start", "work_end", "work_break_start", "work_break_end")) {
    if (all.work_start >= all.work_end) throw new UserError("Work must end after it starts.");
    if (all.work_break_start >= all.work_break_end) throw new UserError("The break must end after it starts.");
    if (all.work_start > all.work_break_start || all.work_break_end > all.work_end) throw new UserError("The break must be inside the working day.");
  }
  if (changed("org.fiscalYearStartMonth") && (await ledgerInUse(tx, orgId))) throw new UserError("The financial year cannot change any more: the books already hold entries, which are numbered and reported by it.");
}

/**
 * The first day registered for VAT can only be what the papers already say: nothing with VAT before it, nothing sold
 * without VAT after it, and no filed return that would change.
 */
async function vatFromRules(tx: Tx, orgId: number, from: string): Promise<void> {
  const org = await orgProfile(orgId);
  const pack = countryPack(org.country);
  if (from && from < pack.vatSince) throw new UserError(`VAT in ${pack.name} began on ${longDay(pack.vatSince)}: choose that day or a later one.`);
  const first = async (q: SQL) => (await tx.execute<{ number: string; day: string }>(q)).rows[0];
  const filed = await first(sql`SELECT 'VAT' AS number, min(period_start)::text AS day FROM vat_returns WHERE organization_id = ${orgId} AND undone_at IS NULL`);
  if (filed?.day && (!from || from > filed.day)) throw new UserError(`A VAT return that starts on ${longDay(filed.day)} is filed, so you were registered by then. Undo the filing first if that is wrong.`);
  const before = from || "9999-12-31";
  const taxed = await first(sql`
    SELECT number, day FROM (
      SELECT number, issue_date::text AS day FROM invoices WHERE organization_id = ${orgId} AND status <> 'cancelled' AND vat_amount > 0 AND issue_date < ${before}
      UNION ALL SELECT number, bill_date::text FROM bills WHERE organization_id = ${orgId} AND status <> 'void' AND vat_amount > 0 AND bill_date < ${before}) x
    ORDER BY day LIMIT 1`);
  if (taxed) throw new UserError(`${taxed.number} of ${longDay(taxed.day)} has VAT on it${from ? `: choose that day or an earlier one` : ", so the company cannot be “not registered”"}. Cancel it first if it was a mistake.`);
  if (!from) return;
  const untaxed = await first(sql`
    SELECT number, issue_date::text AS day FROM invoices
    WHERE organization_id = ${orgId} AND kind = 'sale' AND status <> 'cancelled' AND issue_date >= ${from} AND issue_date < ${org.vatFrom ?? "9999-12-31"}
    ORDER BY issue_date DESC LIMIT 1`);
  if (untaxed) throw new UserError(`${untaxed.number} of ${longDay(untaxed.day)} was issued without VAT. Choose a later day, or cancel it and issue it again with VAT.`);
}

/** Saves answers of any page together, or none of them. Returns what they were, for Undo. */
export const saveValues = (access: Access, input: Record<string, SettingValue>): Promise<Record<string, SettingValue>> => withOrg(access.orgId, (tx) => saveValuesTx(tx, access, input));

/** The same inside a transaction of the caller (withOrg), together with whatever else it saves. */
export async function saveValuesTx(tx: Tx, access: Access, input: Record<string, SettingValue>): Promise<Record<string, SettingValue>> {
  const orgId = access.orgId;
  const entries = Object.entries(input);
  if (!entries.length || entries.length > ALL_SETTINGS.length) return {};
  const [before, { locks }, { country }] = await Promise.all([readAll(orgId), orgPlan(orgId), orgProfile(orgId)]);
  const next: Texts = {};
  for (const [key, value] of entries) {
    const s = settingByKey(key);
    const feature = s && (s.def.feature ?? s.card.feature ?? s.page.feature);
    if (!s || (feature && !access.features.has(feature))) throw new UserError("This setting is not there any more. Open the page again.");
    if (!access.rights.has(s.def.right ?? s.page.edit)) throw new UserError(`Your role (${access.role.label}) may not change “${s.def.label}”.`);
    if (locks[key]) throw new UserError(`“${s.def.label}” is set by ${PRODUCT.name}.`);
    const def = defOf(key, country);
    const bad = settingProblem(def, value);
    if (bad) throw new UserError(bad);
    const text = toText(def, value);
    if (text !== before[key]) next[key] = text;
  }
  const keys = Object.keys(next);
  if (!keys.length) return {};
  await rules(tx, orgId, next, { ...before, ...next });
  await write(tx, orgId, next, access.user.id);
  const pages = [...new Set(keys.map((k) => settingByKey(k)!.page.label))];
  await audit(tx, {
    userId: access.user.id,
    orgId,
    action: "settings.change",
    entity: "setting",
    summary: `${pages.join(", ")}: ${keys.map((k) => settingByKey(k)!.def.label).join(", ")}`,
    before: Object.fromEntries(keys.map((k) => [k, before[k]])),
    after: next,
  });
  return Object.fromEntries(keys.map((k) => [k, fromText(defOf(k, country), before[k])]));
}

/** To the table each key belongs to. */
async function write(tx: Tx, orgId: number, next: Texts, by: number | null): Promise<void> {
  const of = (prefix: string) => Object.fromEntries(Object.entries(next).flatMap(([k, v]) => (k.startsWith(prefix) ? [[k.slice(prefix.length), v]] : [])));
  const now = new Date();

  const own = Object.fromEntries(Object.entries(next).filter(([k]) => k in ALL_DEFAULTS)) as Partial<Record<SettingKey, string>>;
  await setSettings(own, by, tx);

  const brand = of("brand.") as Partial<Record<(typeof BRAND)[number], string>>;
  if (Object.keys(brand).length) {
    const set = { ...brand, updatedAt: now };
    await tx.insert(schema.brandProfile).values({ id: 1, ...set }).onConflictDoUpdate({ target: schema.brandProfile.organizationId, set });
    await configChanged(orgId, "brand", tx);
  }

  const org = of("org.");
  // the legal name of the papers is the company's legal name, one copy each for the books and for the papers
  if (Object.keys(org).length || brand.company) {
    await tx
      .update(schema.organizations)
      .set({ ...(org.name ? { name: org.name } : {}), ...(org.emirate ? { emirate: org.emirate } : {}), ...("vatFrom" in org ? { vatFrom: org.vatFrom || null } : {}), ...(org.fiscalYearStartMonth ? { fiscalYearStartMonth: Number(org.fiscalYearStartMonth) } : {}), ...(brand.company ? { legalName: brand.company } : {}), updatedAt: now })
      .where(eq(schema.organizations.id, orgId));
    await configChanged(orgId, "org", tx);
  }

  const books = of("books.") as Partial<Record<"vatPeriodMonths" | "vatPeriodStartMonth" | "negativeStock", string>>;
  if (Object.keys(books).length) {
    await ensureLedger(tx, orgId);
    await tx
      .update(schema.accountingSettings)
      .set({
        ...(books.vatPeriodMonths ? { vatPeriodMonths: Number(books.vatPeriodMonths) } : {}),
        ...(books.vatPeriodStartMonth ? { vatPeriodStartMonth: Number(books.vatPeriodStartMonth) } : {}),
        ...(books.negativeStock ? { negativeStock: books.negativeStock as "allow" | "block" } : {}),
        updatedAt: now,
        updatedBy: by,
      })
      .where(eq(schema.accountingSettings.organizationId, orgId));
  }
}

/** For the platform console, inside runAsOrg: every setting as text. */
export const platformValues = (orgId: number): Promise<Texts> => readAll(orgId);

/**
 * The same, for values the platform fixed: those of the settings table are read from org_access itself (lib/settings.ts),
 * the others are kept in the company's own tables, so they are written there.
 */
export async function writeFixed(orgId: number, values: Texts): Promise<void> {
  const next = Object.fromEntries(Object.entries(values).filter(([k]) => settingByKey(k) && !(k in ALL_DEFAULTS)));
  if (!Object.keys(next).length) return;
  await withOrg(orgId, async (tx) => {
    await rules(tx, orgId, next, { ...(await readAll(orgId)), ...next });
    await write(tx, orgId, next, null);
    await audit(tx, { userId: null, orgId, action: "settings.change", entity: "setting", summary: `Set by ${PRODUCT.name}: ${Object.keys(next).map((k) => settingByKey(k)!.def.label).join(", ")}`, after: next });
  });
}

/** One of the company's own lists, for a form. */
export async function companyList(key: Extract<SettingKey, `list.${string}`>): Promise<string[]> {
  return fromText({ type: "list" }, (await getSettings())[key]) as string[];
}
