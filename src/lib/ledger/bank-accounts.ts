import "server-only";
import { and, eq, like, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { paymentMethodOf } from "@/lib/ledger/settings-rules";
import { ensureLedger } from "@/lib/ledger/setup";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";

export const bankSchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(120),
  kind: z.enum(["bank", "cash", "card", "petty"]),
  bankName: z.string().trim().max(120).default(""),
  accountNumber: z.string().trim().max(60).default(""),
  iban: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v.replace(/\s+/g, "").toUpperCase())
    .refine((v) => v === "" || /^AE\d{21}$/.test(v) || /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v), "That IBAN does not look right: two letters, two digits, then the account")
    .default(""),
  swift: z.string().trim().max(20).default(""),
  /** Printed on invoices as the account name; empty = our company name. */
  holderName: z.string().trim().max(120).default(""),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type BankAccountInput = z.input<typeof bankSchema>;

/**
 * Adds or changes a bank account or cash box. Each one has its own account in the ledger, under Cash and bank. One of
 * each payment method (cash, bank transfer) is the default on payment forms. One holding money cannot be switched off.
 */
export async function saveBankAccountTx(tx: Tx, orgId: number, userId: number, id: number | null, d: z.output<typeof bankSchema>): Promise<void> {
  const b = schema.bankAccounts;
  const a = schema.ledgerAccounts;
  await ensureLedger(tx, orgId);
  const method = paymentMethodOf(d.kind);
  let rowId = id;
  if (id) {
    const [row] = await tx.select().from(b).where(and(eq(b.id, id), eq(b.organizationId, orgId)));
    if (!row) throw new UserError("That account no longer exists.");
    if (paymentMethodOf(row.kind) !== method) throw new UserError("A cash box cannot become a bank account, or the other way round: add a new one.");
    if (row.isActive && !d.isActive) {
      const [{ bal }] = await tx.select({ bal: sql<number>`coalesce(sum(${schema.journalLines.debit} - ${schema.journalLines.credit}), 0)::float` }).from(schema.journalLines).where(eq(schema.journalLines.accountId, row.accountId));
      if (Math.abs(bal) >= 0.005) throw new UserError(`${row.name} still holds money. Move it first, then switch the account off.`);
      if (row.isDefault) throw new UserError(`${row.name} is the default. Make another account the default first.`);
    }
    await tx.update(b).set({ name: d.name, kind: d.kind, bankName: d.bankName, accountNumber: d.accountNumber, iban: d.iban, swift: d.swift, holderName: d.holderName, isActive: d.isActive }).where(eq(b.id, id));
    // the ledger account shows the same name in the reports
    await tx.update(a).set({ name: d.name, isActive: d.isActive }).where(eq(a.id, row.accountId));
    await audit(tx, { userId, action: "bank_account.update", entity: "bank_account", entityId: id, summary: `Account ${d.name} changed`, before: { name: row.name, bankName: row.bankName, accountNumber: row.accountNumber, iban: row.iban, swift: row.swift, holderName: row.holderName, isActive: row.isActive }, after: d });
  } else {
    const [group] = await tx.select({ id: a.id, code: a.code }).from(a).where(and(eq(a.organizationId, orgId), eq(a.code, "1100"), eq(a.isGroup, true)));
    const [any] = group ? [group] : await tx.select({ id: a.parentId, code: sql<string>`''` }).from(a).where(and(eq(a.organizationId, orgId), eq(a.systemKey, method === "cash" ? "cash" : "bank")));
    if (!any?.id) throw new UserError("The chart of accounts has no Cash and bank group.");
    const taken = await tx.select({ code: a.code }).from(a).where(and(eq(a.organizationId, orgId), like(a.code, "11%")));
    const codes = new Set(taken.map((c) => c.code));
    let n = method === "cash" ? 1130 : 1160;
    while (codes.has(String(n))) n++;
    const [acc] = await tx
      .insert(a)
      .values({ organizationId: orgId, code: String(n), name: d.name, type: "asset", subtype: method === "cash" ? "cash" : "bank", parentId: any.id })
      .returning({ id: a.id });
    const [row] = await tx.insert(b).values({ organizationId: orgId, accountId: acc.id, name: d.name, kind: d.kind, bankName: d.bankName, accountNumber: d.accountNumber, iban: d.iban, swift: d.swift, holderName: d.holderName }).returning({ id: b.id });
    rowId = row.id;
    await audit(tx, { userId, action: "bank_account.create", entity: "bank_account", entityId: row.id, summary: `Account ${d.name} added as ledger account ${n}`, after: d });
  }
  if (d.isDefault && rowId) {
    if (!d.isActive) throw new UserError("An account that is switched off cannot be the default.");
    const kinds = method === "cash" ? (["cash", "petty"] as const) : (["bank", "card"] as const);
    for (const k of kinds) await tx.update(b).set({ isDefault: false }).where(and(eq(b.organizationId, orgId), eq(b.kind, k), ne(b.id, rowId)));
    await tx.update(b).set({ isDefault: true }).where(eq(b.id, rowId));
  }
}
