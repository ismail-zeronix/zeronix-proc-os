/** How two records are told to be the same company. Pure; the search itself is findSimilar() in save.ts. */

/** Lower-case letters and digits only, so "ABC Trading L.L.C." and "abc trading llc" compare equal. */
export function normName(name: string): string {
  return name
    .toLowerCase()
    .replace(/l\.l\.c\.?|fz[- ]?(llc|co|e)|\bltd\b|\blimited\b|\bfzco\b|\bfze\b|\bllc\b/g, "")
    .replace(/[^a-z0-9؀-ۿ]+/g, "");
}

/** A tax number as it is kept: no spaces or dashes, capitals. */
export const cleanTaxNumber = (v: string): string => v.replace(/[\s-]+/g, "").toUpperCase();

/** The last eight digits of a phone number, the same with or without the country code; empty when it is too short to tell. */
export function phoneTail(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-8) : "";
}
