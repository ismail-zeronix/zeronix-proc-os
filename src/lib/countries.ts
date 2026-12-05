import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js/min";

/**
 * Every country the app offers, in one place: ISO code, English name, dial code and flag (an SVG in /public/flags,
 * since Windows draws emoji flags as two letters). Names come from Intl, dial codes from libphonenumber, so nothing here
 * is typed by hand. Used by the country picker, the phone field and anywhere a country is shown.
 */

export type { CountryCode };

export interface Country {
  code: CountryCode;
  name: string;
  /** Without the plus: "971". */
  dial: string;
  flag: string;
}

/** The country assumed when none is set: Zeronix and its customers are in the UAE. */
export const HOME_COUNTRY: CountryCode = "AE";

/** Shown first in pickers: home, the Gulf, then the export markets the team works with most. */
const FIRST: CountryCode[] = ["AE", "SA", "OM", "QA", "BH", "KW", "IQ", "IN", "PK", "EG", "NG", "KE", "ET", "TZ", "UG", "SD", "GB", "US"];

let cache: Country[] | null = null;

const names = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

export function countryName(code: string): string {
  if (!code) return "";
  try {
    return names?.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

export const flagUrl = (code: string) => `/flags/${code.toUpperCase()}.svg`;

/** All countries: the usual ones first, then A to Z. */
export function countries(): Country[] {
  if (cache) return cache;
  const all = getCountries().map((code) => ({ code, name: countryName(code), dial: getCountryCallingCode(code), flag: flagUrl(code) }));
  const rank = (c: Country) => {
    const i = FIRST.indexOf(c.code);
    return i < 0 ? FIRST.length : i;
  };
  cache = all.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return cache;
}

export function isCountryCode(code: unknown): code is CountryCode {
  return typeof code === "string" && (getCountries() as string[]).includes(code);
}

export function countryOf(code: string | null | undefined): Country | null {
  if (!code) return null;
  return countries().find((c) => c.code === code.toUpperCase()) ?? null;
}

/** Search by name, code or dial code ("uae", "AE", "+971", "971"). */
export function searchCountries(q: string): Country[] {
  const s = q.trim().toLowerCase().replace(/^\+/, "");
  if (!s) return countries();
  const aliases: Record<string, CountryCode> = { uae: "AE", emirates: "AE", ksa: "SA", uk: "GB", usa: "US", america: "US" };
  return countries().filter((c) => c.name.toLowerCase().includes(s) || c.code.toLowerCase() === s || c.dial.startsWith(s) || aliases[s] === c.code);
}
