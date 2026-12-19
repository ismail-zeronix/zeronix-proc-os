import { COUNTRIES, countryPack, isCountry } from "@/lib/countries";
import { regimeFor } from "@/lib/tax/regime";

/**
 * What a contact's own country calls things, and how its tax number looks. A customer in Oman has a VATIN whichever
 * country we are in; a country without a pack (lib/countries) has a plain "Tax number" nobody here can check. Pure.
 */

// ISO 3166-1, every country and territory
const CODES =
  "AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW".split(" ");
const NEAR = ["AE", "OM", "SA", "QA", "KW", "BH"];

const names = new Intl.DisplayNames(["en"], { type: "region" });

export const isCountryCode = (code: string): boolean => CODES.includes(code);

/** "Oman", "Saudi Arabia"; empty for an unknown one. */
export function countryName(code: string): string {
  if (isCountry(code)) return countryPack(code).name;
  return isCountryCode(code) ? (names.of(code) ?? code) : "";
}

/** For the country box: ours first, then the neighbours, then the rest from A to Z. */
export function countryChoices(home: string): { code: string; name: string }[] {
  const first = [home, ...NEAR.filter((c) => c !== home)];
  const rest = CODES.filter((c) => !first.includes(c)).map((code) => ({ code, name: countryName(code) }));
  return [...first.map((code) => ({ code, name: countryName(code) })), ...rest.sort((a, b) => a.name.localeCompare(b.name))];
}

export interface CountryTerms {
  /** "TRN", "VATIN", else "Tax number". */
  taxId: string;
  taxIdHint: string;
  /** "Trade licence", "Commercial registration (CR)", else "Registration number". */
  registration: string;
  /** "Emirate", "Governorate", else "State or region". */
  region: string;
  /** The names to pick from; null = typed freely. */
  regions: readonly string[] | null;
  /** Null when the number looks right, or cannot be checked. */
  taxIdProblem: (v: string) => string | null;
}

export function termsOf(country: string): CountryTerms {
  if (!isCountry(country)) return { taxId: "Tax number", taxIdHint: "", registration: "Registration number", region: "State or region", regions: null, taxIdProblem: () => null };
  const p = countryPack(country);
  return { taxId: p.taxIdLabel, taxIdHint: p.taxIdHint, registration: p.companyIdLabel, region: p.regionLabel, regions: p.regions.map((r) => r.name), taxIdProblem: (v) => regimeFor(p.tax).validateTaxId(v) };
}

/** The countries whose rules are known here. */
export const KNOWN_COUNTRIES: readonly string[] = COUNTRIES.map((c) => c.code);
