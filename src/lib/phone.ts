import { AsYouType, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, validatePhoneNumberLength, type CountryCode } from "libphonenumber-js/min";
import examples from "libphonenumber-js/mobile/examples";
import { countryName, HOME_COUNTRY, isCountryCode } from "@/lib/countries";

/**
 * Phone numbers, checked and stored one way. "050 123 4567", "00971501234567" and "+971 50 123 4567" are all
 * +971501234567 (E.164), which is what the unique columns hold, so the same customer or supplier cannot be entered
 * twice under differently typed numbers. Browser and server use the same rules.
 */

export interface ParsedPhone {
  /** "+971501234567", or "" when the number is not valid. */
  e164: string;
  /** As people write it: "+971 50 123 4567". */
  international: string;
  /** The country the number belongs to (it can differ from the one picked when typed with +). */
  country: CountryCode | null;
  valid: boolean;
  /** Why it is not valid, in a sentence. Empty when valid. */
  problem: string;
}

const empty = (problem: string): ParsedPhone => ({ e164: "", international: "", country: null, valid: false, problem });

/** Reads a phone number typed for `country` (a number starting with + or 00 says its own country). */
export function parsePhone(raw: string | null | undefined, country: string | null | undefined = HOME_COUNTRY): ParsedPhone {
  const text = (raw ?? "").trim().replace(/^00/, "+");
  if (!text) return empty("Enter the phone number.");
  if (/[a-z]/i.test(text.replace(/ext\.?|x/gi, ""))) return empty("A phone number has digits only.");
  const home = isCountryCode(country) ? country : HOME_COUNTRY;
  const p = parsePhoneNumberFromString(text, home);
  if (!p) return empty("That does not look like a phone number.");
  if (!p.isValid()) {
    const c = p.country ?? home;
    const where = countryName(c);
    if (validatePhoneNumberLength(text, home) === "INVALID_COUNTRY") return empty("Pick the country, or start the number with + and its country code.");
    const sample = getExampleNumber(c, examples);
    const hint = sample ? ` A mobile there looks like ${sample.formatInternational()}.` : "";
    const want = sample?.nationalNumber.length ?? 0;
    const got = p.nationalNumber.length;
    if (want && got < want) return empty(`Too short for a ${where} number.${hint}`);
    if (want && got > want + 2) return empty(`Too long for a ${where} number.${hint}`);
    return empty(`Not a valid ${where} number.${hint}`);
  }
  return { e164: p.number, international: p.formatInternational(), country: p.country ?? null, valid: true, problem: "" };
}

/** The number in its standard form, or "" when it cannot be read: for matching and for the unique columns. */
export const normalizePhoneE164 = (raw: string | null | undefined, country?: string | null) => parsePhone(raw, country).e164;

/** How a stored number is shown: "+971 50 123 4567" (unreadable ones as they were typed). */
export function formatPhone(raw: string | null | undefined, country?: string | null): string {
  const p = parsePhone(raw, country);
  return p.valid ? p.international : (raw ?? "").trim();
}

/** Formats the part after the country code while it is typed: "501234567" → "50 123 4567". */
export function typeAhead(national: string, country: string): string {
  if (!isCountryCode(country)) return national;
  const dial = `+${getCountryCallingCode(country)}`;
  const digits = national.replace(/\D/g, "").replace(/^0+/, "");
  const out = new AsYouType(country).input(dial + digits);
  return out.startsWith(dial) ? out.slice(dial.length).trim() : digits;
}

/** The number without its country code, for the input next to the +code button. */
export function nationalPart(raw: string | null | undefined, country?: string | null): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const home = isCountryCode(country) ? country : HOME_COUNTRY;
  const p = parsePhoneNumberFromString(text.replace(/^00/, "+"), home);
  return p ? typeAhead(p.nationalNumber, p.country ?? home) : text;
}

/** Whether a search box entry is part of a stored number: "050 123", "50123" and "+97150123" all find +971501234567. */
export function phoneMatches(q: string, e164: string | null | undefined): boolean {
  const digits = q.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length >= 4 && !!e164 && e164.replace(/\D/g, "").includes(digits);
}
