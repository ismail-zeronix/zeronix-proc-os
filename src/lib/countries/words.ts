/**
 * What a company's screens and papers call things, from its country (lib/countries) and tax (lib/tax/regime): "TRN" or
 * "VATIN", "Emirate" or "Governorate", the country's name and its tax authority. Pure: server pages use companyWords()
 * (lib/org.ts), client components useWords() (company context).
 */
import type { Book } from "@/lib/book";
import { regimeFor } from "@/lib/tax/regime";
import { countryPack } from "./index";

const outsideOf = (code: string) => `Outside ${code === "AE" ? "UAE" : countryPack(code).name}`;

export function wordsOf(book: Pick<Book, "country" | "tax" | "code">) {
  const p = countryPack(book.country);
  const regime = regimeFor(book.tax);
  return {
    /** "TRN", "VATIN" */
    taxId: p.taxIdLabel,
    taxIdHint: p.taxIdHint,
    /** "Trade licence", "Commercial registration (CR)" */
    companyId: p.companyIdLabel,
    /** "Emirate", "Governorate" */
    region: p.regionLabel,
    /** The region names to pick from, and one for customers abroad. */
    regions: [...p.regions.map((r) => r.name), outsideOf(p.code)],
    /** What a customer abroad is marked with: "Outside UAE", "Outside Oman". */
    outside: outsideOf(p.code),
    /** The tax number's pattern, for checks in the database (spaces and dashes taken out first). */
    taxIdPattern: p.code === "OM" ? "^OM[0-9]{10}$" : "^[0-9]{15}$",
    /** "United Arab Emirates", "Oman" */
    country: p.name,
    /** "Federal Tax Authority", "Oman Tax Authority" */
    authority: regime.authority,
    /** "AED", "OMR" */
    currency: book.code,
  };
}
export type Words = ReturnType<typeof wordsOf>;

/** An address line from a region alone: "Dubai, United Arab Emirates", "Muscat, Oman". */
export const regionAddress = (region: string, w: Pick<Words, "country">): string => (region ? `${region}, ${w.country}` : "");
