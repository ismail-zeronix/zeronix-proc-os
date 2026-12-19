/**
 * The set-up wizard's answers (/welcome): what they are, what is wrong with them, and what a paper looks like with them.
 * Pure, so the screen says at once what the server will say when everything is saved together at the end.
 */
import { z } from "zod";
import { countryPack } from "@/lib/countries";
import type { CurrencyFormat } from "@/lib/currency";
import { isPaperLang, type PaperLang } from "@/lib/paper-words";
import { PRESETS_LIST } from "@/lib/doc-style";
import { formatProblem, type NumberFormat } from "@/lib/doc-number-format";
import { industryByKey } from "@/lib/industries";
import { fitsCurrency, roundMoney } from "@/lib/money";
import { addDays, longDay } from "@/lib/quotation";
import { isEmail } from "@/lib/recipients";
import { regimeFor, type TaxRegimeKey } from "@/lib/tax/regime";
import { isDay } from "@/lib/validation";
import { featureDef, type FeatureKey } from "@/modules";

export const STEPS = [
  { key: "company", label: "Your company", about: "This is printed on your papers." },
  { key: "business", label: "What you do", about: "It decides which apps you start with. You can switch each one on or off later." },
  { key: "tax", label: "VAT and year", about: "Everything here follows your country's rules." },
  { key: "start", label: "Where you start", about: "The first day of your books here, and the money you have." },
  { key: "papers", label: "Papers and bank", about: "How quotes, invoices and receipts look." },
  { key: "team", label: "Your team", about: "Each person gets their own link and chooses a password." },
  { key: "finish", label: "Check and finish", about: "Nothing is saved to your books before this." },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

/** The questions behind the switches, asked in this order. A question is asked only when the plan has the feature. */
export const QUESTIONS: readonly { key: FeatureKey; ask: string; hint: string }[] = [
  { key: "stock", ask: "Do you keep goods in stock?", hint: "Counts what you have and what it cost" },
  { key: "serials", ask: "Do your goods have serial numbers?", hint: "One for each piece, with its history" },
  { key: "delivery", ask: "Do you send delivery notes?", hint: "Confirm an order, deliver it, then invoice it" },
  { key: "po", ask: "Do you send purchase orders to suppliers?", hint: "Order first, see what is still to come, then enter the bill" },
  { key: "projects", ask: "Do you work on projects or jobs?", hint: "Stages, costs and invoices for each job" },
];

/** Who can be invited in the wizard: the ready roles without the owner. */
export const TEAM_ROLES = ["admin", "accountant", "sales", "store"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

const text = (max: number) => z.string().trim().max(max).catch("");
const answer = z.record(z.string().max(40), z.boolean()).catch({});
const member = z.object({ name: text(80), email: text(200), role: z.enum(TEAM_ROLES).catch("sales") });

/** Half filled in is fine: an answer that cannot be read becomes empty, so a draft always opens. */
const draftSchema = z.object({
  step: z.number().int().min(0).max(STEPS.length - 1).catch(0),
  legalName: text(120),
  legalNameAr: text(160),
  name: text(80),
  licence: text(60),
  region: text(40),
  address: text(300),
  addressAr: text(300),
  phone: text(120),
  email: text(200),
  website: text(200),
  industry: text(40),
  /** Feature by feature, where the person answered; the industry decides the rest. */
  answers: answer,
  vat: z.enum(["", "yes", "no", "unsure"]).catch(""),
  trn: text(30),
  vatFrom: text(10),
  vatMonths: z.enum(["1", "3"]).catch("3"),
  vatStart: z.string().regex(/^([1-9]|1[0-2])$/).catch("1"),
  yearStart: z.string().regex(/^([1-9]|1[0-2])$/).catch("1"),
  start: z.enum(["", "new", "moving"]).catch(""),
  startDate: text(10),
  bank: text(20),
  cash: text(20),
  /** How much of it is share capital; the rest is the owner's own money in the company. Empty = all of it. */
  capital: text(20),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#1f3a68"),
  preset: z.enum(PRESETS_LIST).catch("classic"),
  lang: z.custom<PaperLang>(isPaperLang).catch("en"),
  quotePrefix: text(12),
  quoteNext: text(9),
  invoicePrefix: text(12),
  invoiceNext: text(9),
  bankName: text(120),
  accountNumber: text(60),
  iban: text(40),
  swift: text(20),
  team: z.array(member).max(20).catch([]),
});
export type SetupDraft = z.output<typeof draftSchema>;
export type SetupMember = SetupDraft["team"][number];

/** Any saved or sent answers as a whole draft; `known` fills what has not been answered. */
export function readDraft(input: unknown, known: Partial<SetupDraft> = {}): SetupDraft {
  const given = input && typeof input === "object" ? input : {};
  return draftSchema.parse({ ...known, ...given });
}

/** What the checks need to know about the company. */
export interface SetupFacts {
  country: string;
  tax: TaxRegimeKey;
  currency: CurrencyFormat;
  today: string;
  /** What the plan allows. */
  allowed: readonly FeatureKey[];
  /** How many people can still join; null = no limit. */
  room: number | null;
  /** The books already hold entries (set-up was put off): the day they start stays. */
  booksFrom: string | null;
  quote: NumberFormat & { next: number };
  invoice: NumberFormat & { next: number };
  myEmail: string;
}

/** An amount as typed: "12,500.50". Empty is nothing; NaN when it is not a number. */
export function typedAmount(s: string): number {
  const t = s.replace(/[,\s]/g, "");
  return t === "" ? 0 : /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Number(t) : NaN;
}

/** Is the feature on with these answers: what was answered, else what the industry starts with, with what it needs. */
export function wants(d: Pick<SetupDraft, "industry" | "answers">, key: FeatureKey, allowed: readonly FeatureKey[]): boolean {
  if (!allowed.includes(key)) return false;
  const needs = featureDef(key).needs;
  if (d.answers[key] === false) return false;
  if (needs && !(needs === "stock" ? wants(d, "stock", allowed) : allowed.includes(needs))) return false;
  return d.answers[key] ?? !!industryByKey(d.industry)?.features.includes(key);
}

/** Every feature the company starts with. */
export function startFeatures(d: SetupDraft, allowed: readonly FeatureKey[]): FeatureKey[] {
  const on = new Set(allowed.filter((k) => wants(d, k, allowed)));
  for (const k of [...on]) {
    const needs = featureDef(k).needs;
    if (needs) on.add(needs);
  }
  return [...on];
}

export const registered = (d: Pick<SetupDraft, "vat">) => d.vat === "yes";
export const cleanTaxId = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();
export const cleanIban = (s: string) => s.replace(/\s+/g, "").toUpperCase();
/** The people typed in, without the empty lines. */
export const members = (d: SetupDraft) => d.team.filter((m) => m.name || m.email);

/** What the owner put in, in the company's currency: where it is, and what it counts as. */
export function startMoney(d: SetupDraft, c: Pick<CurrencyFormat, "decimals">): { bank: number; cash: number; capital: number; owner: number } {
  const r = (s: string) => roundMoney(typedAmount(s), c.decimals);
  const [bank, cash] = [r(d.bank), r(d.cash)];
  const all = roundMoney(bank + cash, c.decimals);
  const capital = d.capital === "" ? all : r(d.capital);
  return { bank, cash, capital, owner: roundMoney(all - capital, c.decimals) };
}

const nextOf = (s: string) => (s === "" ? 1 : /^\d+$/.test(s) ? Number(s) : NaN);
/** The number the first quote or invoice will carry. */
export const numberFormat = (d: SetupDraft, kind: "quote" | "invoice", f: SetupFacts): NumberFormat & { next: number } => ({ ...f[kind], prefix: d[`${kind}Prefix`], next: nextOf(d[`${kind}Next`]) });

/** The financial year of today, with the month chosen: numbers that carry the year write this one. */
export const fiscalYear = (d: Pick<SetupDraft, "yearStart">, today: string): number => Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= Number(d.yearStart) ? 0 : 1);

/** The first thing wrong in a step, in words; null when it is complete. */
export function stepProblem(key: StepKey, d: SetupDraft, f: SetupFacts): string | null {
  const pack = countryPack(f.country);
  if (key === "company") {
    if (d.legalName.length < 2) return "Enter the legal name, as on your licence.";
    if (!pack.regions.some((r) => r.key === d.region)) return `Choose the ${pack.regionLabel.toLowerCase()}.`;
    if (!d.address) return "Enter the address: a tax invoice must show it.";
    if (!d.phone) return "Enter a phone number.";
    if (d.email && !isEmail(d.email)) return "That email address does not look right.";
  }
  if (key === "business" && !industryByKey(d.industry)) return "Choose what comes closest to your business.";
  if (key === "tax") {
    if (!d.vat) return "Say if the company is registered for VAT.";
    if (registered(d)) {
      if (!d.trn) return `Enter the ${pack.taxIdLabel}: a tax invoice cannot be issued without it.`;
      const bad = regimeFor(f.tax).validateTaxId(cleanTaxId(d.trn));
      if (bad) return bad;
      if (!isDay(d.vatFrom)) return "Enter the day your registration began. It is on the certificate.";
      if (d.vatFrom < pack.vatSince) return `VAT in ${pack.name} began on ${longDay(pack.vatSince)}: enter that day or a later one.`;
    }
  }
  if (key === "start" && !f.booksFrom) {
    if (!d.start) return "Choose one of the two.";
    if (!isDay(d.startDate)) return "Choose the first day.";
    if (d.start === "new") {
      if (d.startDate > f.today) return "The first day cannot be in the future.";
      const { code, decimals } = f.currency;
      for (const [what, v] of [["bank", d.bank], ["cash", d.cash], ["share capital", d.capital]] as const) {
        const n = typedAmount(v);
        if (Number.isNaN(n)) return `The ${what} amount is not a number.`;
        if (n > 1e11) return `The ${what} amount is too large.`;
        if (!fitsCurrency(n, decimals)) return `${code} has ${decimals} decimals: check the ${what} amount.`;
      }
      if (startMoney(d, f.currency).owner < 0) return "The share capital is more than the money you have in bank and cash.";
    } else if (d.startDate > addDays(f.today, 31)) return "The books cannot start more than a month ahead.";
  }
  if (key === "papers") {
    for (const kind of ["quote", "invoice"] as const) {
      const n = numberFormat(d, kind, f);
      const bad = formatProblem(n);
      if (bad) return `${kind === "quote" ? "Quotes" : "Invoices"}: ${bad}`;
      if (!Number.isInteger(n.next) || n.next < 1) return `The next ${kind} number must be 1 or more.`;
    }
    const iban = cleanIban(d.iban);
    if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return "That IBAN does not look right: two letters, two digits, then the account.";
    if ((iban || d.accountNumber || d.swift) && d.bankName.length < 2) return "Enter the name of the bank.";
  }
  if (key === "team") {
    const list = members(d);
    const seen = new Set<string>([f.myEmail.toLowerCase()]);
    for (const m of list) {
      if (!isEmail(m.email)) return `${m.name || m.email || "One person"}: enter a valid email address.`;
      const e = m.email.toLowerCase();
      if (seen.has(e)) return e === f.myEmail.toLowerCase() ? "You are in already: your own email is on the list." : `${m.email} is on the list twice.`;
      seen.add(e);
    }
    if (f.room != null && list.length > f.room) return f.room === 0 ? "Your package is for one person. Leave this empty and ask us when you need more." : `Your package has room for ${f.room} more ${f.room === 1 ? "person" : "people"}.`;
  }
  return null;
}

/** The first step that is not complete, with what is wrong; null when everything can be saved. */
export function firstProblem(d: SetupDraft, f: SetupFacts): { step: number; text: string } | null {
  for (const [step, s] of STEPS.entries()) {
    const text = stepProblem(s.key, d, f);
    if (text) return { step, text };
  }
  return null;
}
