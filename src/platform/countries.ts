import "server-only";
import { sql } from "drizzle-orm";
import type { PlatformSession } from "@/lib/auth/platform-token";
import { COUNTRIES, countryPack, type CountryCode } from "@/lib/countries";
import { dubaiToday } from "@/lib/dates";
import { UserError } from "@/lib/user-error";
import { platformDb, schema } from "./db";
import { platformAudit } from "./session";

const C = schema.platformCountries;
const O = schema.organizations;

/** Every country there are rules for (lib/countries), with what the platform decided about it and how many companies are in it. */
export async function listCountries() {
  const [rows, used] = await Promise.all([platformDb.select().from(C), platformDb.select({ code: O.country, n: sql<number>`count(*)::int` }).from(O).groupBy(O.country)]);
  return COUNTRIES.map((pack) => {
    const r = rows.find((x) => x.code === pack.code);
    return { pack, isOffered: r?.isOffered ?? true, checkedBy: r?.checkedBy ?? "", checkedOn: r?.checkedOn ?? null, companies: used.find((u) => u.code === pack.code)?.n ?? 0 };
  });
}

/** The countries a new company can be made in. */
export const offeredCountries = async (): Promise<CountryCode[]> => (await listCountries()).filter((c) => c.isOffered).map((c) => c.pack.code);

export async function assertOffered(code: string): Promise<void> {
  if (!(await offeredCountries()).some((c) => c === code)) throw new UserError(`${countryPack(code).name} is not offered now. Turn it on under Countries first.`);
}

export interface CountryInput {
  code: CountryCode;
  isOffered: boolean;
  /** Both, or neither. */
  checkedBy: string;
  checkedOn: string | null;
}

export async function saveCountry(admin: PlatformSession, input: CountryInput): Promise<void> {
  const pack = countryPack(input.code);
  const checkedBy = input.checkedBy.trim().slice(0, 120);
  const checkedOn = input.checkedOn || null;
  if (!!checkedBy !== !!checkedOn) throw new UserError("Give both the accountant's name and the day they checked it, or leave both empty.");
  if (checkedOn && checkedOn > dubaiToday()) throw new UserError("The day it was checked cannot be in the future.");
  const before = (await listCountries()).find((c) => c.pack.code === input.code)!;
  if (!input.isOffered && !(await offeredCountries()).some((c) => c !== input.code)) throw new UserError("At least one country must be offered.");
  const changes = [
    before.isOffered !== input.isOffered && (input.isOffered ? "offered to new companies" : "not offered to new companies any more"),
    (before.checkedBy !== checkedBy || before.checkedOn !== checkedOn) && (checkedOn ? `tax rules checked by ${checkedBy} on ${checkedOn}` : "tax rules not checked by an accountant"),
  ].filter(Boolean);
  if (!changes.length) return;
  const set = { isOffered: input.isOffered, checkedBy, checkedOn, updatedAt: new Date() };
  await platformDb.insert(C).values({ code: input.code, ...set }).onConflictDoUpdate({ target: C.code, set });
  await platformAudit({ admin, action: "country.save", summary: `${pack.name}: ${changes.join(", ")}` });
}
