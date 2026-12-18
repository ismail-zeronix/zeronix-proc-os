import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { cache } from "react";
import { schema } from "@/db";
import { getBrand } from "@/lib/brand";
import { currentOrgId, withOrg } from "@/lib/org";

export interface PrintedBank {
  name: string;
  accountName: string;
  accountNumber: string;
  iban: string;
  swift: string;
}

/**
 * The bank account customers pay into, as invoices, statements and proposals print it: the usual one of Settings ›
 * Accounting › Bank and cash accounts. Null while it has no number or IBAN.
 */
export const printedBank = cache(async (): Promise<PrintedBank | null> => {
  const orgId = await currentOrgId();
  const b = schema.bankAccounts;
  const [[acc], brand] = await Promise.all([
    withOrg(orgId, (tx) =>
      tx
        .select({ bankName: b.bankName, accountNumber: b.accountNumber, iban: b.iban, swift: b.swift, holderName: b.holderName })
        .from(b)
        .where(and(eq(b.organizationId, orgId), eq(b.kind, "bank"), eq(b.isActive, true), eq(b.isDefault, true)))
        .orderBy(asc(b.id))
        .limit(1),
    ),
    getBrand(),
  ]);
  if (!acc || !(acc.accountNumber.trim() || acc.iban.trim())) return null;
  return { name: acc.bankName, accountName: acc.holderName || brand.company, accountNumber: acc.accountNumber, iban: acc.iban, swift: acc.swift };
});
