import "server-only";
import { eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db, runAsOrg, schema } from "@/db";
import { resolveOrgId } from "@/db/org-context";
import { UserError } from "@/lib/user-error";
import { getBrandRow } from "@/lib/brand";
import { registeredOn, type Book } from "@/lib/book";
import type { CountryCode } from "@/lib/countries";
import { currencyFormat, type CurrencyFormat } from "@/lib/currency";
import { dubaiToday } from "@/lib/dates";
import { printersOf, type Printers } from "@/lib/money";
import { wordsOf, type Words } from "@/lib/countries/words";
import { orgCached } from "@/lib/org-config";
import { getSetting } from "@/lib/settings";
import type { Tx } from "@/lib/tx";
import { type TaxRegimeKey } from "@/lib/tax/regime";

/**
 * Organisations (tenants). Every table carries organization_id with the org_isolation row-level-security
 * policy, and the connection pool sets app.org_id for every query (db/index.ts, db/org-context.ts), so a query only ever
 * sees the current organisation's rows. withOrg() also sets it inside one transaction, as the ledger has always done.
 */

/**
 * The organisation the current work is for: runAsOrg(), else the signed-in user's. A request with neither has
 * no organisation, and that is an error.
 */
export async function currentOrgId(): Promise<number> {
  const org = await resolveOrgId();
  if (!org) throw new UserError("Please sign in again.");
  return org;
}

/** Tells Postgres which organisation this transaction works for (read by the org_isolation policies). */
export async function setTxOrg(tx: Tx, orgId: number): Promise<void> {
  if (!Number.isInteger(orgId) || orgId < 1) throw new Error(`Bad organisation id: ${orgId}`);
  await tx.execute(sql`SELECT set_config('app.org_id', ${String(orgId)}, true)`);
}

/** Runs `fn` in a transaction scoped to one organisation. Use it for every ledger read and write. */
export function withOrg<T>(orgId: number, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return runAsOrg(orgId, () =>
    db.transaction(async (tx) => {
      await setTxOrg(tx, orgId);
      return fn(tx);
    }),
  );
}

export interface OrgProfile {
  id: number;
  name: string;
  legalName: string;
  country: string;
  baseCurrency: string;
  taxRegime: TaxRegimeKey;
  emirate: string;
  /** The first day registered for VAT; null = not registered. */
  vatFrom: string | null;
  fiscalYearStartMonth: number;
  /** The set-up wizard: not finished, put off, or done. */
  setupState: "open" | "later" | "done";
  timezone: string;
  /** TRN in the UAE, GSTIN in India. Set in Admin › Settings › Company & branding (setting quote_trn). */
  taxRegNo: string;
  tradeLicense: string;
}

/**
 * Everything accounting needs to know about an organisation. The TRN and trade licence live where the documents read
 * them (Accounts › Settings, brand profile), one copy each, per organisation. Left out: the current organisation.
 */
export const orgProfile = cache(async (orgId?: number): Promise<OrgProfile> => {
  const id = orgId ?? (await currentOrgId());
  // the organisation row is kept between requests (lib/org-config.ts); its writers call configChanged(id, "org")
  const [org, trn, brand] = await runAsOrg(id, () =>
    Promise.all([orgCached(id, "org", async () => (await db.select().from(schema.organizations).where(eq(schema.organizations.id, id)).limit(1))[0] ?? null), getSetting("quote_trn"), getBrandRow()]),
  );
  if (!org) throw new Error(`Organisation ${id} not found`);
  return {
    id: org.id,
    name: org.name,
    legalName: org.legalName || org.name,
    country: org.country,
    baseCurrency: org.baseCurrency,
    taxRegime: org.taxRegime,
    emirate: org.emirate,
    vatFrom: org.vatFrom,
    fiscalYearStartMonth: org.fiscalYearStartMonth,
    setupState: org.setupState,
    timezone: org.timezone,
    taxRegNo: trn.trim(),
    tradeLicense: brand?.tradeLicense ?? "",
  };
});

/** A company's currency and tax (lib/book.ts): every amount of its books is rounded and written this way. */
export const bookOf = (o: Pick<OrgProfile, "baseCurrency" | "taxRegime" | "country" | "vatFrom">): Book => ({ ...currencyFormat(o.baseCurrency), tax: o.taxRegime, vatFrom: o.vatFrom, country: o.country as CountryCode });

/** The book of an organisation: for ledger posting and jobs, which know the organisation they work for. */
export const orgBook = cache(async (orgId: number): Promise<Book> => bookOf(await orgProfile(orgId)));

/** The book of the current company (a page, an action). */
export const companyBook = cache(async (): Promise<Book> => bookOf(await orgProfile()));

/** Is the current company registered for VAT today? What is not about one document's own day asks this. */
export const companyVat = cache(async (): Promise<boolean> => registeredOn(await companyBook(), dubaiToday()));

/** Money printers in the current company's currency, for a server page: `const { money } = await companyMoney();` */
export const companyMoney = cache(async (): Promise<Printers> => printersOf(await companyBook()));

/** What the current company's screens call the tax number, the regions and the country (lib/countries/words.ts). */
export const companyWords = cache(async (): Promise<Words> => wordsOf(await companyBook()));

/** The company's own currency: every amount of its books is in it. */
export const companyCurrency = cache(async (): Promise<CurrencyFormat> => companyBook());

/** The fiscal year a day falls in, named by the calendar year it starts in (India: 2026-05-10 → 2026, 2027-02-01 → 2026). */
export function fiscalYearOf(day: string, startMonth: number): number {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  return m >= startMonth ? y : y - 1;
}
