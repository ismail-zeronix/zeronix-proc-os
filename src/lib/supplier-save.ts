import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { isCountryCode } from "@/lib/countries";
import { CURRENCIES } from "@/lib/fx";
import { checkPartyPhone, phoneTakenError } from "@/lib/party-phone";
import { trnProblem } from "@/lib/sales";
import { SUPPLIER_TYPE_KEYS } from "@/lib/supplier-types";
import { parseInput, UserError } from "@/lib/user-error";

/**
 * Saving a supplier, the same from Accounts and Procurement (one record, one form: components/supplier-form.tsx).
 * The phone is required, checked for its country and unique among suppliers. Only a bill Claude enters may add one without
 * (`phoneRequired` false): not every bill prints a phone.
 */

export const supplierSchema = z.object({
  name: z.string().trim().min(2, "Enter the supplier name").max(160),
  country: z.string().trim().refine(isCountryCode, "Pick the country").default("AE"),
  phone: z.string().trim().max(60).default(""),
  contactName: z.string().trim().max(120).default(""),
  email: z
    .string()
    .trim()
    .max(200)
    .default("")
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Check the email address"),
  location: z.string().trim().max(120).default(""),
  address: z.string().trim().max(300).default(""),
  trn: z.string().trim().max(30).default(""),
  type: z.enum(SUPPLIER_TYPE_KEYS).default("other"),
  defaultCurrency: z.enum(CURRENCIES).default("AED"),
  termsDays: z.number().int().min(0).max(365).default(30),
  bankName: z.string().trim().max(120).default(""),
  iban: z.string().trim().max(40).default(""),
  supplies: z.string().trim().max(2000).default(""),
  notes: z.string().trim().max(2000).default(""),
  isActive: z.boolean().default(true),
});
export type SupplierInput = z.input<typeof supplierSchema>;

/** Everything the supplier form shows. */
export async function supplierRecord(id: number) {
  const s = schema.suppliers;
  const [row] = await db
    .select({ id: s.id, name: s.name, country: s.country, phone: s.phone, contactName: s.contactName, email: s.email, location: s.location, address: s.address, trn: s.trn, type: s.type, defaultCurrency: s.defaultCurrency, termsDays: s.termsDays, bankName: s.bankName, iban: s.iban, supplies: s.supplies, notes: s.notes, isActive: s.isActive })
    .from(s)
    .where(eq(s.id, id));
  if (!row) throw new UserError("That supplier no longer exists.");
  return row;
}
export type SupplierRecord = Awaited<ReturnType<typeof supplierRecord>>;

/** Adds (`id` null) or changes a supplier; returns its id. */
export async function saveSupplierRecord(userId: number, id: number | null, input: SupplierInput, opts: { phoneRequired?: boolean } = {}): Promise<number> {
  const d = parseInput(supplierSchema, input);
  const badTrn = d.country === "AE" && trnProblem(d.trn);
  if (badTrn) throw new UserError(badTrn);
  const s = schema.suppliers;
  const [dup] = await db
    .select({ id: s.id })
    .from(s)
    .where(and(sql`lower(${s.name}) = lower(${d.name})`, id ? ne(s.id, id) : undefined));
  if (dup) throw new UserError(`"${d.name}" is already a supplier. Pick it from the list.`);
  const ph = await checkPartyPhone("supplier", d.phone, d.country, { exceptId: id, required: opts.phoneRequired });
  const values = { ...d, ...ph };
  if (!id) {
    const [row] = await db.insert(s).values(values).returning({ id: s.id }).catch((e) => phoneTakenError(e, "supplier", ph.phoneE164));
    await audit(db, { userId, action: "supplier.create", entity: "supplier", entityId: row.id, summary: `Supplier ${d.name} added`, after: values });
    return row.id;
  }
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(s).where(eq(s.id, id)).for("update");
    if (!before) throw new UserError("That supplier no longer exists.");
    await tx.update(s).set(values).where(eq(s.id, id)).catch((e) => phoneTakenError(e, "supplier", ph.phoneE164));
    // bank details changing is what auditors look for first (payment fraud)
    const bank = before.bankName !== d.bankName || before.iban !== d.iban;
    await audit(tx, { userId, action: bank ? "supplier.billing" : "supplier.update", entity: "supplier", entityId: id, summary: `${d.name} changed${bank ? " (bank details)" : ""}`, before, after: values });
  });
  return id;
}
