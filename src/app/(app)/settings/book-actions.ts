"use server";

import { and, desc, eq, isNull } from "drizzle-orm";
import { dayString } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { assertCan } from "@/lib/access/guard";
import { dubaiToday } from "@/lib/dates";
import { bankSchema, saveBankAccountTx, type BankAccountInput } from "@/lib/ledger/bank-accounts";
import { MAPPABLE_KEYS } from "@/lib/ledger/settings-rules";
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

/**
 * Adds or changes a bank account or cash box. Each one has its own account in the ledger, under Cash and bank. One of
 * each payment method (cash, bank transfer) is the default on payment forms. One holding money cannot be switched off.
 */
export async function saveBankAccount(id: number | null, input: BankAccountInput) {
  const me = await assertCan("books.edit");
  const d = parseOr(bankSchema, input, "Check the account.");
  const orgId = await currentOrgId();
  await withOrg(orgId, (tx) => saveBankAccountTx(tx, orgId, me.id, id, d));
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
