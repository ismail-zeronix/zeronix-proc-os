"use client";

import { createContext, useContext } from "react";
import { EARLY_REASONS, LATE_REASONS } from "@/lib/attendance";
import { TERMS_OPTIONS } from "@/lib/invoicing";
import { GOODS_UNITS, SERVICE_UNITS, type ItemKind } from "@/lib/items";
import { INDUSTRIES, LOST_REASONS, SOURCES } from "@/lib/sales";
import { registeredOn, type Book } from "@/lib/book";
import { dubaiToday } from "@/lib/dates";
import { printersOf } from "@/lib/money";
import { wordsOf } from "@/lib/countries/words";
import type { FeatureKey, Right } from "@/modules";

/** The company's own lists (Settings), offered in the forms. What a record keeps is the word itself. */
export interface CompanyLists {
  terms: number[];
  units: string[];
  serviceUnits: string[];
  leadSources: string[];
  lostReasons: string[];
  customerIndustries: string[];
  lateReasons: string[];
  earlyReasons: string[];
}

/** What every form of the company may need, given once by the app's layout. */
export interface CompanyInfo {
  /** Its one currency and its country's tax: every amount on its screens is rounded and written this way. */
  book: Book;
  features: readonly FeatureKey[];
  rights: readonly Right[];
  lists: CompanyLists;
  /** Credit days a new customer document and a new supplier start with. */
  customerTerms: number;
  supplierTerms: number;
  /** What the company calls the maker's code of a product ("Part number", "Model"...). */
  refLabel: string;
  /** It may invoice before it buys (Settings › Items and stock › How you sell). */
  sellFirst: boolean;
}

/** Our own lists, for screens outside a company (the design pages) and tests. */
export const STANDARD_LISTS: CompanyLists = {
  terms: [...TERMS_OPTIONS],
  units: [...GOODS_UNITS],
  serviceUnits: [...SERVICE_UNITS],
  leadSources: [...SOURCES],
  lostReasons: [...LOST_REASONS],
  customerIndustries: [...INDUSTRIES],
  lateReasons: [...LATE_REASONS],
  earlyReasons: [...EARLY_REASONS],
};

// no default company: a screen outside one has no currency to round to, and says so instead of guessing
const Company = createContext<CompanyInfo | null>(null);

export function CompanyProvider({ value, children }: { value: CompanyInfo; children: React.ReactNode }) {
  return <Company.Provider value={value}>{children}</Company.Provider>;
}

export function useCompany(): CompanyInfo {
  const c = useContext(Company);
  if (!c) throw new Error("useCompany: this screen is not inside a company (CompanyProvider)");
  return c;
}
export const useLists = () => useCompany().lists;
/** The company's currency and tax, for amounts worked out on the screen. */
export const useBook = () => useCompany().book;
/** Is the company registered for VAT on that day (left out: today)? A form about one document gives the document's day. */
export const useVat = (day?: string): boolean => registeredOn(useCompany().book, day || dubaiToday());
/** Money printers in the company's currency: `const { money } = useMoney();` */
export const useMoney = () => printersOf(useCompany().book);
/** What the company's country calls the tax number, the regions and itself: `const w = useWords();` */
export const useWords = () => wordsOf(useCompany().book);

/** The units an item of this kind can be counted in. */
export const unitsOf = (lists: CompanyLists, kind: ItemKind): string[] => (kind === "service" ? lists.serviceUnits : lists.units);

/** The credit days to choose from, with the one a document already has even when the list no longer offers it. */
export const termsWith = (terms: readonly number[], value?: number): number[] => (value === undefined || terms.includes(value) ? [...terms] : [...terms, value].sort((a, b) => a - b));

/** "TRN" or "VATIN": the tax number as the company's country calls it, for a label in any company screen. */
export function TaxId() {
  return <>{useWords().taxId}</>;
}

/** "Emirate" or "Governorate". */
export function RegionLabel() {
  return <>{useWords().region}</>;
}
