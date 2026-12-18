"use server";

import { and, desc, eq, isNull, like, ne, sql } from "drizzle-orm";
import { dayString } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertCan } from "@/lib/access/guard";
import { dubaiToday } from "@/lib/dates";
import { MAPPABLE_KEYS, paymentMethodOf } from "@/lib/ledger/settings-rules";
import { ensureLedger } from "@/lib/ledger/setup";
import { currentOrgId, withOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { parseInput, UserError } from "@/lib/user-error";

const parseOr = <T,>(s: z.ZodType<T>, input: unknown, fallback: string): T => {
  const r = s.safeParse(input);
  if (!r.success) throw new UserError(r.error.issues[0]?.message ?? fallback);
  return r.data;
};

function refresh() {
  revalidatePath("/", "layout");
}

/**
 * Closes the books up to a day: nothing can be posted on or before it, by anyone (the database refuses too). A filed VAT
 * return or a finished year stays as it was filed. Empty opens everything again, which needs a reason in the audit trail.
 */
export async function setLockDate(date: string | null, reason: string) {
  const me = await assertCan("books.edit");
  const day = date ? dayString("Pick a valid date").parse(date) : null;
  const why = parseInput(z.string().trim().max(300), reason);
  if (day && day > dubaiToday()) throw new UserError("The lock date cannot be in the future: that would stop today's work.");
  const orgId = await currentOrgId();
  await withOrg(orgId, async (tx) => {
    await ensureLedger(tx, orgId);
    const [s] = await tx.select({ lockDate: schema.accountingSettings.lockDate }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
    const before = s?.lockDate ?? null;
    if (before === day) return;
    // moving back reopens closed work, so say why
    if (before && (!day || day < before) && why.length < 3) throw new UserError("Say why the books are being reopened.");
    const [filed] = await tx
      .select({ end: schema.vatReturns.periodEnd })
      .from(schema.vatReturns)
      .where(and(eq(schema.vatReturns.organizationId, orgId), isNull(schema.vatReturns.undoneAt)))
      .orderBy(desc(schema.vatReturns.periodEnd))
      .limit(1);
    if (filed && (!day || day < filed.end)) throw new UserError(`The VAT return up to ${longDay(filed.end)} is filed, so that period stays locked. Undo the filing on the VAT return page first.`);
    await tx.update(schema.accountingSettings).set({ lockDate: day, updatedAt: new Date(), updatedBy: me.id }).where(eq(schema.accountingSettings.organizationId, orgId));
    await audit(tx, {
      userId: me.id,
      action: "settings.lock_date",
      entity: "settings",
      summary: day ? `Books locked up to ${longDay(day)}${why ? `: ${why}` : ""}` : `Books unlocked: ${why}`,
      before: { lockDate: before },
      after: { lockDate: day, reason: why },
    });
  });
  refresh();
}

const bankSchema = z.object({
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
export async function saveBankAccount(id: number | null, input: BankAccountInput) {
  const me = await assertCan("books.edit");
  const d = parseOr(bankSchema, input, "Check the account.");
  const orgId = await currentOrgId();
  const b = schema.bankAccounts;
  const a = schema.ledgerAccounts;
  await withOrg(orgId, async (tx) => {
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
      await audit(tx, { userId: me.id, action: "bank_account.update", entity: "bank_account", entityId: id, summary: `Account ${d.name} changed`, before: { name: row.name, bankName: row.bankName, accountNumber: row.accountNumber, iban: row.iban, swift: row.swift, holderName: row.holderName, isActive: row.isActive }, after: d });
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
      await audit(tx, { userId: me.id, action: "bank_account.create", entity: "bank_account", entityId: row.id, summary: `Account ${d.name} added as ledger account ${n}`, after: d });
    }
    if (d.isDefault && rowId) {
      if (!d.isActive) throw new UserError("An account that is switched off cannot be the default.");
      const kinds = method === "cash" ? (["cash", "petty"] as const) : (["bank", "card"] as const);
      for (const k of kinds) await tx.update(b).set({ isDefault: false }).where(and(eq(b.organizationId, orgId), eq(b.kind, k), ne(b.id, rowId)));
      await tx.update(b).set({ isDefault: true }).where(eq(b.id, rowId));
    }
  });
  refresh();
}

/** Which ledger account each sales type and expense category posts to. Leaving one out goes back to its usual account. */
export async function saveAccountMap(input: Record<string, number | null>) {
  const me = await assertCan("books.edit");
  const orgId = await currentOrgId();
  const a = schema.ledgerAccounts;
  await withOrg(orgId, async (tx) => {
    await ensureLedger(tx, orgId);
    const accounts = await tx.select({ id: a.id, code: a.code, name: a.name, type: a.type, isGroup: a.isGroup, isActive: a.isActive, systemKey: a.systemKey }).from(a).where(eq(a.organizationId, orgId));
    const byId = new Map(accounts.map((x) => [x.id, x]));
    const map: Record<string, number> = {};
    for (const [key, id] of Object.entries(input)) {
      const def = MAPPABLE_KEYS.find((m) => m.key === key);
      if (!def) throw new UserError("That account is not there any more. Open the page again.");
      if (id == null) continue;
      const acc = byId.get(id);
      if (!acc) throw new UserError("One of those accounts no longer exists.");
      if (acc.isGroup) throw new UserError(`${acc.code} ${acc.name} is a group: pick one of the accounts under it.`);
      if (!acc.isActive) throw new UserError(`${acc.code} ${acc.name} is switched off.`);
      if (acc.type !== def.type) throw new UserError(`${def.label} must post to ${def.type === "income" ? "an income" : "an expense"} account, and ${acc.code} ${acc.name} is not one.`);
      // the account it already goes to needs no entry
      if (acc.systemKey !== key) map[key] = id;
    }
    const [s] = await tx.select({ m: schema.accountingSettings.accountMap }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, orgId));
    await tx.update(schema.accountingSettings).set({ accountMap: map, updatedAt: new Date(), updatedBy: me.id }).where(eq(schema.accountingSettings.organizationId, orgId));
    await audit(tx, { userId: me.id, action: "settings.default_accounts", entity: "settings", summary: "Default accounts changed", before: s?.m ?? {}, after: map });
  });
  refresh();
}
