/**
 * Everything about a country in one place: its currency, time zone, tax and what its papers call things. A new company
 * takes its country's values when the platform makes it; adding a country is adding one entry here and its tax regime
 * (lib/tax/regime.ts), not changing screens. Pure, so client forms read it too.
 */
import type { TaxRegimeKey } from "@/lib/tax/regime";

export interface Region {
  key: string;
  name: string;
  nameAr: string;
}

export interface CountryPack {
  code: "AE" | "OM";
  name: string;
  nameAr: string;
  /** ISO code of the company's one currency (lib/currency.ts knows its decimals). */
  currency: string;
  timezone: string;
  tax: TaxRegimeKey;
  /** What the tax number is called on papers and forms, in English and Arabic. */
  taxIdLabel: string;
  taxIdLabelAr: string;
  taxIdHint: string;
  /** What the company's registration is called. */
  companyIdLabel: string;
  companyIdLabelAr: string;
  /** What the regions are called, and the list. */
  regionLabel: string;
  regionLabelAr: string;
  regions: readonly Region[];
  /** The day the country's VAT began: no company can be registered before it. */
  vatSince: string;
  /** Registration for VAT is required above this many in a year (voluntary above the second figure). */
  vatMustRegister: number;
  vatMayRegister: number;
  phonePrefix: string;
  /** The chart of accounts a new company of the country starts with (lib/ledger/coa-templates.ts). */
  coaTemplate: string;
}

const AE: CountryPack = {
  code: "AE",
  name: "United Arab Emirates",
  nameAr: "الإمارات العربية المتحدة",
  currency: "AED",
  timezone: "Asia/Dubai",
  tax: "AE_VAT",
  taxIdLabel: "TRN",
  taxIdLabelAr: "رقم التسجيل الضريبي",
  taxIdHint: "Tax registration number: 15 digits",
  companyIdLabel: "Trade licence",
  companyIdLabelAr: "الرخصة التجارية",
  regionLabel: "Emirate",
  regionLabelAr: "الإمارة",
  regions: [
    { key: "abu_dhabi", name: "Abu Dhabi", nameAr: "أبوظبي" },
    { key: "dubai", name: "Dubai", nameAr: "دبي" },
    { key: "sharjah", name: "Sharjah", nameAr: "الشارقة" },
    { key: "ajman", name: "Ajman", nameAr: "عجمان" },
    { key: "umm_al_quwain", name: "Umm Al Quwain", nameAr: "أم القيوين" },
    { key: "ras_al_khaimah", name: "Ras Al Khaimah", nameAr: "رأس الخيمة" },
    { key: "fujairah", name: "Fujairah", nameAr: "الفجيرة" },
  ],
  vatSince: "2018-01-01",
  vatMustRegister: 375_000,
  vatMayRegister: 187_500,
  phonePrefix: "+971",
  coaTemplate: "ae-trading",
};

const OM: CountryPack = {
  code: "OM",
  name: "Oman",
  nameAr: "سلطنة عمان",
  currency: "OMR",
  timezone: "Asia/Muscat",
  tax: "OM_VAT",
  taxIdLabel: "VATIN",
  taxIdLabelAr: "رقم التعريف الضريبي",
  taxIdHint: "VAT identification number: OM and 10 digits",
  companyIdLabel: "Commercial registration (CR)",
  companyIdLabelAr: "السجل التجاري",
  regionLabel: "Governorate",
  regionLabelAr: "المحافظة",
  regions: [
    { key: "muscat", name: "Muscat", nameAr: "مسقط" },
    { key: "dhofar", name: "Dhofar", nameAr: "ظفار" },
    { key: "musandam", name: "Musandam", nameAr: "مسندم" },
    { key: "al_buraimi", name: "Al Buraimi", nameAr: "البريمي" },
    { key: "ad_dakhiliyah", name: "Ad Dakhiliyah", nameAr: "الداخلية" },
    { key: "north_al_batinah", name: "North Al Batinah", nameAr: "شمال الباطنة" },
    { key: "south_al_batinah", name: "South Al Batinah", nameAr: "جنوب الباطنة" },
    { key: "south_ash_sharqiyah", name: "South Ash Sharqiyah", nameAr: "جنوب الشرقية" },
    { key: "north_ash_sharqiyah", name: "North Ash Sharqiyah", nameAr: "شمال الشرقية" },
    { key: "adh_dhahirah", name: "Adh Dhahirah", nameAr: "الظاهرة" },
    { key: "al_wusta", name: "Al Wusta", nameAr: "الوسطى" },
  ],
  vatSince: "2021-04-16",
  vatMustRegister: 38_500,
  vatMayRegister: 19_250,
  phonePrefix: "+968",
  coaTemplate: "om-trading",
};

export const COUNTRIES: readonly CountryPack[] = [AE, OM];
export type CountryCode = CountryPack["code"];

export const isCountry = (code: string): code is CountryCode => COUNTRIES.some((c) => c.code === code);

/** The pack of a country. Unknown codes are a mistake in the data, not something to guess around. */
export function countryPack(code: string): CountryPack {
  const c = COUNTRIES.find((x) => x.code === code);
  if (!c) throw new Error(`No country pack for "${code}"`);
  return c;
}

/** A region of the country by its key or its name ("dubai", "Dubai"); null when it is not one of them. */
export function regionOf(pack: CountryPack, value: string): Region | null {
  const v = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return pack.regions.find((r) => r.key === v || r.name.toLowerCase().replace(/[\s-]+/g, "_") === v) ?? null;
}
