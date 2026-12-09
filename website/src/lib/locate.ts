"use client";

import { COUNTRIES, countryByCode, UAE, type Country } from "./countries";

/**
 * The country to preselect at the checkout, the way large shops do it: never a location popup in the middle of paying.
 * 1. the browser's location, only when the visitor had already allowed it for this site;
 * 2. the country of their IP address (no permission needed);
 * 3. their time zone, when the shop cannot be asked;
 * 4. the UAE.
 * It only fills in a first choice: the shopper can change the country and the phone code at any time.
 */

const KEY = "zx-country";
const WAIT_MS = 3000;

/** Time zones of the countries most visitors come from. */
const ZONES: Record<string, string> = {
  "Asia/Riyadh": "SA", "Asia/Muscat": "OM", "Asia/Qatar": "QA", "Asia/Bahrain": "BH", "Asia/Kuwait": "KW", "Asia/Baghdad": "IQ", "Asia/Amman": "JO", "Asia/Beirut": "LB", "Asia/Aden": "YE",
  "Africa/Cairo": "EG", "Africa/Nairobi": "KE", "Africa/Dar_es_Salaam": "TZ", "Africa/Kampala": "UG", "Africa/Addis_Ababa": "ET", "Africa/Mogadishu": "SO", "Africa/Lagos": "NG", "Africa/Accra": "GH", "Africa/Khartoum": "SD", "Africa/Johannesburg": "ZA",
  "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Karachi": "PK", "Asia/Dhaka": "BD", "Asia/Colombo": "LK", "Asia/Kathmandu": "NP", "Asia/Katmandu": "NP", "Asia/Manila": "PH", "Europe/Istanbul": "TR", "Europe/London": "GB",
};

/** A country code as one of ours; Canada shares the United States line. Anywhere we do not list is null. */
export const listed = (code: string | undefined): Country | null => countryByCode(code === "CA" ? "US" : code) ?? null;

async function position(): Promise<{ lat: number; lon: number } | null> {
  try {
    if ((await navigator.permissions.query({ name: "geolocation" })).state !== "granted") return null;
    const p = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { maximumAge: 3600_000, timeout: 1500 }));
    // about 1 km: enough for the country, and no more than that is sent
    return { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 };
  } catch {
    return null;
  }
}

async function fromShop(): Promise<string | undefined> {
  const at = await position();
  const res = await fetch("/api/geo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(at ?? {}) });
  return ((await res.json()) as { country?: string }).country || undefined;
}

export async function locateCountry(): Promise<Country> {
  try {
    const had = COUNTRIES.find((c) => c.code === sessionStorage.getItem(KEY));
    if (had) return had;
  } catch {
    /* private window: asked again */
  }
  const late = new Promise<undefined>((done) => setTimeout(() => done(undefined), WAIT_MS));
  const code = await Promise.race([fromShop().catch(() => undefined), late]);
  if (!code) return listed(ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone]) ?? UAE;
  const country = listed(code) ?? UAE;
  try {
    sessionStorage.setItem(KEY, country.code);
  } catch {
    /* fine */
  }
  return country;
}
