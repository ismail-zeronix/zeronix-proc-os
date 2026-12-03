/**
 * Countries for phone numbers and export orders: the UAE first, then the GCC, then everywhere we ship to from Dubai
 * (lib/export-markets.ts) and the countries most of our UAE buyers come from. `dial` is the calling code without "+".
 */

export interface Country {
  /** ISO 3166-1 alpha-2, upper case. */
  code: string;
  name: string;
  dial: string;
}

const c = (code: string, name: string, dial: string): Country => ({ code, name, dial });

export const COUNTRIES: Country[] = [
  c("AE", "United Arab Emirates", "971"),
  c("SA", "Saudi Arabia", "966"),
  c("OM", "Oman", "968"),
  c("QA", "Qatar", "974"),
  c("BH", "Bahrain", "973"),
  c("KW", "Kuwait", "965"),
  c("IQ", "Iraq", "964"),
  c("JO", "Jordan", "962"),
  c("LB", "Lebanon", "961"),
  c("YE", "Yemen", "967"),
  c("EG", "Egypt", "20"),
  c("MA", "Morocco", "212"),
  c("DZ", "Algeria", "213"),
  c("TN", "Tunisia", "216"),
  c("LY", "Libya", "218"),
  c("SD", "Sudan", "249"),
  c("SS", "South Sudan", "211"),
  c("KE", "Kenya", "254"),
  c("TZ", "Tanzania", "255"),
  c("UG", "Uganda", "256"),
  c("ET", "Ethiopia", "251"),
  c("SO", "Somalia", "252"),
  c("RW", "Rwanda", "250"),
  c("BI", "Burundi", "257"),
  c("DJ", "Djibouti", "253"),
  c("ER", "Eritrea", "291"),
  c("NG", "Nigeria", "234"),
  c("GH", "Ghana", "233"),
  c("CI", "Côte d'Ivoire", "225"),
  c("SN", "Senegal", "221"),
  c("CM", "Cameroon", "237"),
  c("BJ", "Benin", "229"),
  c("TG", "Togo", "228"),
  c("GN", "Guinea", "224"),
  c("SL", "Sierra Leone", "232"),
  c("LR", "Liberia", "231"),
  c("GM", "The Gambia", "220"),
  c("GW", "Guinea-Bissau", "245"),
  c("CV", "Cabo Verde", "238"),
  c("ML", "Mali", "223"),
  c("BF", "Burkina Faso", "226"),
  c("NE", "Niger", "227"),
  c("MR", "Mauritania", "222"),
  c("CD", "DR Congo", "243"),
  c("CG", "Republic of the Congo", "242"),
  c("GA", "Gabon", "241"),
  c("GQ", "Equatorial Guinea", "240"),
  c("TD", "Chad", "235"),
  c("CF", "Central African Republic", "236"),
  c("ST", "São Tomé and Príncipe", "239"),
  c("ZA", "South Africa", "27"),
  c("ZW", "Zimbabwe", "263"),
  c("ZM", "Zambia", "260"),
  c("MZ", "Mozambique", "258"),
  c("MW", "Malawi", "265"),
  c("AO", "Angola", "244"),
  c("NA", "Namibia", "264"),
  c("BW", "Botswana", "267"),
  c("SZ", "Eswatini", "268"),
  c("LS", "Lesotho", "266"),
  c("MU", "Mauritius", "230"),
  c("SC", "Seychelles", "248"),
  c("MG", "Madagascar", "261"),
  c("KM", "Comoros", "269"),
  c("IN", "India", "91"),
  c("PK", "Pakistan", "92"),
  c("BD", "Bangladesh", "880"),
  c("LK", "Sri Lanka", "94"),
  c("NP", "Nepal", "977"),
  c("PH", "Philippines", "63"),
  c("AF", "Afghanistan", "93"),
  c("TR", "Türkiye", "90"),
  c("GB", "United Kingdom", "44"),
  c("US", "United States / Canada", "1"),
  c("DE", "Germany", "49"),
  c("FR", "France", "33"),
  c("IT", "Italy", "39"),
  c("NL", "Netherlands", "31"),
  c("RU", "Russia", "7"),
  c("CN", "China", "86"),
  c("AU", "Australia", "61"),
];

export const UAE = COUNTRIES[0];

export const countryByCode = (code: string | null | undefined): Country | undefined => COUNTRIES.find((x) => x.code === code);

/**
 * Splits a stored "+966 50 123 4567" back into its country and the rest. Numbers without a "+" are taken as UAE (the
 * way people type them here: 050 123 4567). Longer calling codes win (+971 before +97).
 */
export function splitPhone(phone: string): { country: Country; national: string } {
  const p = phone.trim();
  if (!p.startsWith("+") && !p.startsWith("00")) return { country: UAE, national: p };
  const digits = p.replace(/^00/, "").replace(/\D/g, "");
  const hit = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((x) => digits.startsWith(x.dial));
  if (!hit) return { country: UAE, national: p };
  return { country: hit, national: digits.slice(hit.dial.length) };
}
