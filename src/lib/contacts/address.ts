import { countryName } from "./country";

/** A contact's address in parts, as e-invoicing asks for it, and as the lines a paper prints. Pure. */
export interface AddressParts {
  street: string;
  area: string;
  city: string;
  region: string;
  postcode: string;
  country: string;
}

export const ADDRESS_KEYS = ["street", "area", "city", "region", "postcode", "country"] as const;

/** Anything beyond the country, which a new contact always starts with. */
export const hasAddress = (a: AddressParts): boolean => [a.street, a.area, a.city, a.region].some((x) => x.trim());

const says = (text: string, word: string) => text.toLowerCase().includes(word.toLowerCase());

/** "Office 12, Al Quoz 3" / "Dubai, United Arab Emirates". Empty when nothing but the country is known. */
export function addressText(a: AddressParts): string {
  if (!hasAddress(a)) return "";
  const top = [a.street, a.area].map((x) => x.trim()).filter(Boolean);
  const written = top.join("\n");
  // an address once typed in one box may already name its city
  const place = [a.city.trim(), a.region.trim()].filter((x, i, all) => x && all.indexOf(x) === i && !says(written, x));
  const country = countryName(a.country);
  const last = [...place, country && !says(written, country) ? country : ""].filter(Boolean).join(", ");
  return [...top, [last, a.postcode.trim()].filter(Boolean).join(" ")].filter(Boolean).join("\n");
}

/** In one line, for lists and headers. */
export const addressLine = (a: AddressParts): string => addressText(a).replace(/\s*\n\s*/g, ", ");
