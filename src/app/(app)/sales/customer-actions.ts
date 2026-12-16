"use server";

import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertAnyApp } from "@/lib/auth/session";
import { assertCompany } from "@/lib/auth/visibility";
import { audit } from "@/lib/audit";
import { saveCompanyOwners } from "@/lib/company-owners";
import { isCountryCode } from "@/lib/countries";
import { isEmail } from "@/lib/mail/compose";
import { currentOrgId } from "@/lib/org";
import { checkPartyPhone, phoneTakenError } from "@/lib/party-phone";
import { normName, trnProblem } from "@/lib/sales";
import { customerOwnerUsers, duplicateCompany } from "@/lib/sales-data";
import { parseInput, UserError } from "@/lib/user-error";

const companyId$ = z.number().int().positive();
const C = schema.companies;
const DETAILS = { name: C.name, country: C.country, emirate: C.emirate, phone: C.phone, email: C.email, trn: C.trn, address: C.address };

/** The billing details of a customer, for the Edit customer window (documents, projects, deals, the customer list). */
export async function customerDetails(companyId: number) {
  await assertAnyApp("sales", "accounts", "crm");
  const id = parseInput(companyId$, companyId);
  await assertCompany(id, true);
  const [c] = await db.select(DETAILS).from(C).where(eq(C.id, id));
  if (!c) throw new UserError("That customer no longer exists.");
  return c;
}

const detailsSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer name").max(160),
  country: z.string().trim().refine(isCountryCode, "Pick the country"),
  emirate: z.string().trim().max(60),
  phone: z.string().trim().max(60),
  email: z.string().trim().max(200).refine((v) => v === "" || isEmail(v), "That email address does not look right"),
  trn: z.string().trim().max(30),
  address: z.string().trim().max(500),
});

/**
 * Corrects a customer from wherever they show. It is the one company record CRM, Sales and Accounts share, so
 * quotes and orders show it at once; an invoice already issued keeps the name it was issued with until it is edited.
 */
export async function saveCustomerDetails(companyId: number, input: z.input<typeof detailsSchema>) {
  const me = await assertAnyApp("sales", "accounts", "crm");
  const id = parseInput(companyId$, companyId);
  await assertCompany(id, true);
  const d = parseInput(detailsSchema, input);
  const badTrn = trnProblem(d.trn);
  if (badTrn) throw new UserError(badTrn);
  const [before] = await db.select(DETAILS).from(C).where(eq(C.id, id));
  if (!before) throw new UserError("That customer no longer exists.");
  const dup = await duplicateCompany(d.name, id);
  if (dup) throw new UserError(`"${dup.name}" already exists. Two customers cannot have the same name.`);
  // an old record without a phone (or with one typed long ago) can still be corrected
  const ph = d.phone === before.phone ? {} : await checkPartyPhone("customer", d.phone, d.country, { exceptId: id });
  const next = { ...d, ...ph, emirate: d.country === "AE" ? (d.emirate === "Outside UAE" ? "" : d.emirate) : "Outside UAE" };
  const changed = (Object.keys(DETAILS) as (keyof typeof DETAILS)[]).filter((k) => next[k] !== before[k]);
  if (changed.length) {
    const orgId = await currentOrgId();
    await db.transaction(async (tx) => {
      await tx
        .update(C)
        .set({ ...next, nameNorm: normName(d.name) })
        .where(eq(C.id, id))
        .catch((e) => phoneTakenError(e, "customer", (ph as { phoneE164?: string }).phoneE164 ?? ""));
      const label = { name: "name", country: "country", emirate: "emirate", phone: "phone", email: "email", trn: "TRN", address: "address" };
      await tx.insert(schema.activities).values({ type: "change", body: `Customer details changed: ${changed.map((k) => (k === "name" ? `name ${before.name} → ${next.name}` : label[k])).join(", ")}`, companyId: id, userId: me.id });
      await audit(tx, { orgId, userId: me.id, action: "customer.update", entity: "company", entityId: id, summary: `Customer ${next.name}: ${changed.map((k) => label[k]).join(", ")} changed`, before, after: next });
    });
    revalidatePath("/sales", "layout");
    revalidatePath("/crm", "layout");
    revalidatePath("/accounts", "layout");
  }
  return { id, name: next.name, trn: next.trn, phone: next.phone, address: next.address || (next.emirate ? `${next.emirate}, United Arab Emirates` : "") };
}

/**
 * Sets who looks after a customer (several people allowed, the first is the main owner). Every owner sees the customer
 * in their lists. Like sharing a deal, only admins and "All data" users change it.
 */
export async function setCustomerOwners(companyId: number, userIds: number[]) {
  const me = await assertAnyApp("sales", "accounts");
  const v = await assertCompany(companyId);
  if (!v.seesAll) throw new UserError("Only an admin can change who owns a customer.");
  const ids = [...new Set(z.array(z.number().int().positive()).max(10).parse(userIds))];
  const ok = new Set((await customerOwnerUsers()).map((u) => u.id));
  if (ids.some((i) => !ok.has(i))) throw new UserError("One of the people you picked cannot use CRM or Sales.");
  const names = ids.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
  const [company] = await db.select({ id: schema.companies.id }).from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!company) throw new UserError("That customer no longer exists.");
  await db.transaction(async (tx) => {
    await saveCompanyOwners(tx, companyId, ids);
    await tx.insert(schema.activities).values({
      type: "owner",
      body: ids.length ? `Customer owners: ${ids.map((i) => names.find((n) => n.id === i)?.name ?? "?").join(", ")}.` : "Customer has no owner.",
      companyId,
      userId: me.id,
    });
  });
  revalidatePath("/sales", "layout");
  revalidatePath("/crm", "layout");
}
