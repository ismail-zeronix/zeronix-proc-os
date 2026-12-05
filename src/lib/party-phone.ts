import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { HOME_COUNTRY, isCountryCode } from "@/lib/countries";
import { parsePhone } from "@/lib/phone";
import { UserError } from "@/lib/user-error";

/**
 * The phone of a customer or supplier: required, checked for its country, and not already someone else's. Customers and
 * suppliers are checked separately (a company can be both). The unique indexes companies_phone_uq / suppliers_phone_uq
 * back this up when two people save at the same moment (phoneTakenError).
 */

export type Party = "customer" | "supplier";

export interface CheckedPhone {
  /** As shown: "+971 50 123 4567". */
  phone: string;
  /** As matched: "+971501234567". */
  phoneE164: string;
}

const table = (party: Party) => (party === "customer" ? schema.companies : schema.suppliers);

/** Who already has this number (another record than `exceptId`), or null. */
export async function phoneOwner(party: Party, e164: string, exceptId?: number | null): Promise<{ id: number; name: string } | null> {
  if (!e164) return null;
  const t = table(party);
  const [row] = await db
    .select({ id: t.id, name: t.name })
    .from(t)
    .where(and(eq(t.phoneE164, e164), exceptId ? ne(t.id, exceptId) : undefined))
    .limit(1);
  return row ?? null;
}

const takenText = (party: Party, phone: string, name: string) => `${phone} already belongs to ${party === "customer" ? "customer" : "supplier"} "${name}". Pick them instead of adding them twice.`;

/** Checks a phone typed on a form. `required` false lets an empty one through (automatic records). */
export async function checkPartyPhone(party: Party, raw: string | null | undefined, country: string | null | undefined, opts: { exceptId?: number | null; required?: boolean } = {}): Promise<CheckedPhone> {
  const text = (raw ?? "").trim();
  if (!text) {
    if (opts.required === false) return { phone: "", phoneE164: "" };
    throw new UserError("Enter the phone number.");
  }
  const p = parsePhone(text, isCountryCode(country) ? country : HOME_COUNTRY);
  if (!p.valid) throw new UserError(`Phone: ${p.problem}`);
  const taken = await phoneOwner(party, p.e164, opts.exceptId);
  if (taken) throw new UserError(takenText(party, p.international, taken.name));
  return { phone: p.international, phoneE164: p.e164 };
}

/**
 * For records made by the system (website orders, WhatsApp intake): the number in standard form when it is valid and
 * free, else kept as typed without the unique key, so the order or message is never lost over a phone.
 */
export async function softPartyPhone(party: Party, raw: string | null | undefined, country?: string | null, exceptId?: number | null): Promise<CheckedPhone> {
  const text = (raw ?? "").trim();
  const p = parsePhone(text, isCountryCode(country) ? country : HOME_COUNTRY);
  if (!p.valid) return { phone: text, phoneE164: "" };
  if (await phoneOwner(party, p.e164, exceptId)) return { phone: p.international, phoneE164: "" };
  return { phone: p.international, phoneE164: p.e164 };
}

/** A unique-index refusal (two saves at once) turned into the same message as the check. */
export async function phoneTakenError(e: unknown, party: Party, e164: string): Promise<never> {
  const code = (e as { code?: string; cause?: { code?: string } })?.cause?.code ?? (e as { code?: string })?.code;
  if (code === "23505" && e164) {
    const owner = await phoneOwner(party, e164);
    throw new UserError(takenText(party, e164, owner?.name ?? "another record"));
  }
  throw e;
}
