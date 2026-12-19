import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { companyFeatures, orgPlan } from "@/lib/access/plan";
import { audit } from "@/lib/audit";
import type { Access } from "@/lib/auth/session";
import { getBrandRow } from "@/lib/brand";
import { countryPack } from "@/lib/countries";
import { dubaiToday } from "@/lib/dates";
import { listSeries, saveSeries } from "@/lib/doc-numbers";
import { normalizeDocStyle, parseDocStyles, PRESETS } from "@/lib/doc-style";
import { applyIndustry } from "@/lib/industry-apply";
import { startStockTx, stockDocsFrom } from "@/lib/inventory/start";
import { createInvite, emailInvite, peopleRoom } from "@/lib/invites";
import { bankSchema, saveBankAccountTx } from "@/lib/ledger/bank-accounts";
import { ledgerInUse, ledgerStart, postExistingDocuments } from "@/lib/ledger/documents";
import { openNewBusinessTx, startBooksTx } from "@/lib/ledger/start-books";
import { ensureLedger } from "@/lib/ledger/setup";
import { configChanged } from "@/lib/org-config";
import { bookOf, orgProfile, withOrg } from "@/lib/org";
import { getSettings, setSettings } from "@/lib/settings";
import { saveValuesTx } from "@/lib/settings/values";
import { paperLang } from "@/lib/paper-words";
import { longDay } from "@/lib/quotation";
import { DEFAULT_BRAND } from "@/lib/signature";
import { parseInput, UserError } from "@/lib/user-error";
import { roleLabel } from "@/modules/roles";
import { cleanIban, cleanTaxId, firstProblem, members, numberFormat, readDraft, registered, startFeatures, startMoney, STEPS, wants, type SetupDraft, type SetupFacts } from "./draft";

/**
 * The set-up wizard (/welcome). Its answers are kept as a draft while the owner goes through it; at the end everything is
 * saved in one transaction: either the company is set up, or nothing changed.
 */

function parsed(text: string): unknown {
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

/** The answers so far, filled in with what the company already has, and the facts the checks need. */
export async function loadSetup(access: Access): Promise<{ draft: SetupDraft; facts: SetupFacts }> {
  const { orgId } = access;
  const [org, set, brand, states, room, series, books] = await Promise.all([
    orgProfile(orgId),
    getSettings(),
    getBrandRow(),
    companyFeatures(orgId),
    peopleRoom(),
    listSeries(),
    withOrg(orgId, async (tx) => {
      await ensureLedger(tx, orgId);
      const b = schema.bankAccounts;
      const [[bank], [s], used, start] = await Promise.all([
        tx.select().from(b).where(and(eq(b.organizationId, orgId), eq(b.kind, "bank"), eq(b.isDefault, true))).limit(1),
        tx.select().from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId)),
        ledgerInUse(tx, orgId),
        ledgerStart(tx, orgId),
      ]);
      return { bank, months: s?.vatPeriodMonths ?? 3, first: s?.vatPeriodStartMonth ?? 1, used, start };
    }),
  ]);
  const pack = countryPack(org.country);
  const today = dubaiToday();
  const one = (key: "quote" | "invoice") => {
    const s = series.find((x) => x.key === key)!;
    return { prefix: s.prefix, year: s.year, digits: s.digits, yearly: s.yearly, next: s.next };
  };
  const facts: SetupFacts = {
    country: org.country,
    tax: org.taxRegime,
    currency: bookOf(org),
    today,
    allowed: states.filter((s) => s.allowed).map((s) => s.key),
    room: room.limit == null ? null : Math.max(0, room.limit - room.active),
    booksFrom: books.used ? books.start : null,
    quote: one("quote"),
    invoice: one("invoice"),
    myEmail: access.user.email,
  };
  const draft = readDraft(parsed(set.setup_draft), {
    legalName: brand?.company || org.name,
    legalNameAr: set.company_ar,
    name: org.name,
    licence: brand?.tradeLicense ?? "",
    region: pack.regions.some((r) => r.key === org.emirate) ? org.emirate : pack.regions[0].key,
    address: brand?.address ?? "",
    addressAr: set.address_ar,
    phone: brand?.mainPhone ?? "",
    email: brand?.docEmail || access.user.email,
    website: brand?.website ?? "",
    vat: set.quote_trn ? "yes" : "",
    trn: set.quote_trn,
    vatFrom: set.quote_trn ? (org.vatFrom ?? "") : "",
    vatMonths: String(books.months) as "1" | "3",
    vatStart: String(books.first),
    yearStart: String(org.fiscalYearStartMonth),
    startDate: books.start ?? today,
    color: brand?.color || DEFAULT_BRAND.color,
    preset: parseDocStyles(set.doc_style).all.preset,
    lang: paperLang(set.paper_lang),
    quotePrefix: facts.quote.prefix,
    quoteNext: String(facts.quote.next),
    invoicePrefix: facts.invoice.prefix,
    invoiceNext: String(facts.invoice.next),
    bankName: books.bank?.bankName ?? "",
    accountNumber: books.bank?.accountNumber ?? "",
    iban: books.bank?.iban ?? "",
    swift: books.bank?.swift ?? "",
  });
  return { draft, facts };
}

const setState = async (orgId: number, state: "later" | "done", tx: Parameters<typeof configChanged>[2]) => {
  await tx!.update(schema.organizations).set({ setupState: state, updatedAt: new Date() }).where(eq(schema.organizations.id, orgId));
  await configChanged(orgId, undefined, tx);
};

/** Keeps the answers so far: closing the page loses nothing, and another admin can go on. */
export async function keepDraft(access: Access, input: unknown): Promise<void> {
  if ((await orgProfile(access.orgId)).setupState === "done") return;
  await setSettings({ setup_draft: JSON.stringify(readDraft(input)) }, access.user.id);
}

/** Put off: the app opens as it is, and the home page reminds the owner. */
export async function putOff(access: Access, input: unknown): Promise<void> {
  await keepDraft(access, input);
  if ((await orgProfile(access.orgId)).setupState !== "open") return;
  await withOrg(access.orgId, async (tx) => {
    await setState(access.orgId, "later", tx);
    await audit(tx, { userId: access.user.id, action: "setup.later", entity: "organization", entityId: access.orgId, summary: "Set-up put off" });
  });
}

export interface SetupResult {
  invites: { email: string; name: string; role: string; url: string; emailed: boolean; problem?: string }[];
  /** What the owner should know: the opening entry, what was left for later. */
  notes: string[];
  moving: boolean;
}

/** Saves every answer together, or nothing; then makes the invitations. */
export async function finishSetup(access: Access, input: unknown): Promise<SetupResult> {
  const { orgId, user } = access;
  const { facts } = await loadSetup(access);
  const d = readDraft(input);
  const bad = firstProblem(d, facts);
  if (bad) throw new UserError(`${STEPS[bad.step].label}: ${bad.text}`);
  const { locks } = await orgPlan(orgId);
  const vat = registered(d);
  const features = startFeatures(d, facts.allowed);
  const notes: string[] = [];

  const values = {
    "brand.company": d.legalName,
    company_ar: d.legalNameAr,
    "org.name": d.name || d.legalName.slice(0, 80),
    "brand.tradeLicense": d.licence,
    "brand.address": d.address,
    address_ar: d.addressAr,
    "brand.mainPhone": d.phone,
    "brand.docEmail": d.email,
    "brand.website": d.website,
    "brand.color": d.color,
    "org.emirate": d.region,
    "org.vatFrom": vat ? d.vatFrom : "",
    quote_trn: vat ? cleanTaxId(d.trn) : "",
    "books.vatPeriodMonths": d.vatMonths,
    "books.vatPeriodStartMonth": d.vatStart,
    paper_lang: d.lang,
    ...(facts.booksFrom ? {} : { "org.fiscalYearStartMonth": d.yearStart }),
  };

  await withOrg(orgId, async (tx) => {
    const O = schema.organizations;
    const [org] = await tx.select({ state: O.setupState }).from(O).where(eq(O.id, orgId)).for("update");
    if (org?.state === "done") throw new UserError("This company is set up already. Open the app; everything can be changed in Settings.");

    // what the platform fixed keeps its value
    await saveValuesTx(tx, access, Object.fromEntries(Object.entries(values).filter(([k]) => !locks[k])));
    const styles = parseDocStyles((await getSettings()).doc_style);
    if (styles.all.preset !== d.preset) await setSettings({ doc_style: JSON.stringify({ ...styles, all: normalizeDocStyle(PRESETS[d.preset]) }) }, user.id, tx);
    await applyIndustry(tx, orgId, d.industry, features);

    for (const kind of ["quote", "invoice"] as const) {
      const n = numberFormat(d, kind, facts);
      if (n.prefix === facts[kind].prefix && n.next === facts[kind].next) continue;
      await saveSeries(tx, kind, { prefix: n.prefix, year: n.year, digits: n.digits, yearly: n.yearly, next: n.next, reason: "Set when the company was set up" }, { id: user.id });
    }

    await ensureLedger(tx, orgId);
    if (d.bankName) {
      const b = schema.bankAccounts;
      const [main] = await tx.select().from(b).where(and(eq(b.organizationId, orgId), eq(b.kind, "bank"), eq(b.isDefault, true))).limit(1);
      const account = { name: d.bankName, kind: "bank" as const, bankName: d.bankName, accountNumber: d.accountNumber, iban: cleanIban(d.iban), swift: d.swift, holderName: main?.holderName ?? "", isDefault: true };
      await saveBankAccountTx(tx, orgId, user.id, main?.id ?? null, parseInput(bankSchema, account));
    }

    if (!facts.booksFrom) {
      await startBooksTx(tx, orgId, user.id, d.startDate);
      if (d.start === "new") {
        const opening = await openNewBusinessTx(tx, orgId, user.id, startMoney(d, facts.currency));
        if (opening) notes.push(`Your opening balances are booked as ${opening.number}.`);
      }
      // papers made while the set-up was put off go into the books now
      const late = await postExistingDocuments(tx, orgId, user.id);
      if (late.posted) notes.push(`${late.posted} entries were booked for the papers you made before.`);
      if (d.start === "new" && wants(d, "stock", facts.allowed)) {
        // a new business has an empty shelf; goods it sold or bought before this day need a count, so that is left to them
        if ((await stockDocsFrom(tx, orgId, d.startDate)).length) notes.push("Stock has not started, because there are papers with goods on them already. Start it in Settings › Items and stock.");
        else await startStockTx(tx, orgId, user.id, { date: d.startDate, lines: [] });
      }
    }

    await setSettings({ setup_draft: "" }, user.id, tx);
    await setState(orgId, "done", tx);
    await audit(tx, {
      userId: user.id,
      orgId,
      action: "setup.finish",
      entity: "organization",
      entityId: orgId,
      summary: `Company set up: ${d.start === "moving" ? "moving from another system" : "new business"}, books from ${longDay(facts.booksFrom ?? d.startDate)}${vat ? "" : ", not registered for VAT"}`,
      after: { industry: d.industry, features, start: d.start, startDate: d.startDate },
    });
  });

  return { invites: await invite(access, d), notes, moving: d.start === "moving" && !facts.booksFrom };
}

/** The links of the team. One that cannot be made does not stop the others: the owner sees why. */
async function invite(access: Access, d: SetupDraft): Promise<SetupResult["invites"]> {
  const out: SetupResult["invites"] = [];
  for (const m of members(d)) {
    const row = { email: m.email.toLowerCase(), name: m.name, role: roleLabel(m.role) };
    try {
      const { url, expiresAt } = await createInvite(access.orgId, { email: m.email, name: m.name, role: m.role, createdBy: access.user.id });
      const emailed = await emailInvite({ to: row.email, name: m.name, orgName: d.name || d.legalName, url, expiresAt, by: access.user.name });
      await audit(db, { userId: access.user.id, action: "invite.create", entity: "user", summary: `${row.email} invited as ${row.role}${emailed ? " (emailed)" : ""}`, after: { email: row.email, role: row.role } });
      out.push({ ...row, url, emailed });
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      out.push({ ...row, url: "", emailed: false, problem: e.message });
    }
  }
  return out;
}
