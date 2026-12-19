import "server-only";
import { and, count, eq, lt } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import { dubaiToday } from "@/lib/dates";
import { addDays, longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import { ledgerInUse, ledgerStart } from "./documents";
import { openingEntry } from "./opening-data";
import { postEntry } from "./post";
import { ensureLedger } from "./setup";

/**
 * The day the ledger starts: documents from that day on post to it, older balances come as one opening entry. It can only move
 * while no documents or opening balances are live in the ledger, and hand journals must still fall on or after it.
 */
export async function startBooksTx(tx: Tx, orgId: number, userId: number, day: string): Promise<void> {
  if (day > addDays(dubaiToday(), 31)) throw new UserError("The books cannot start more than a month ahead.");
  await ensureLedger(tx, orgId);
  const before = await ledgerStart(tx, orgId);
  if (before !== day && (await ledgerInUse(tx, orgId))) throw new UserError("The books already hold documents or opening balances, so the day they started stays as it is.");
  const [{ n: earlier }] = await tx
    .select({ n: count() })
    .from(schema.journalEntries)
    .where(and(eq(schema.journalEntries.organizationId, orgId), eq(schema.journalEntries.sourceType, "manual"), lt(schema.journalEntries.date, day)));
  if (earlier > 0) throw new UserError("Some journals are dated before that day. Pick an earlier one.");
  await tx.update(schema.accountingSettings).set({ cutoverDate: day, updatedAt: new Date(), updatedBy: userId }).where(eq(schema.accountingSettings.organizationId, orgId));
  await audit(tx, { userId, orgId, action: "ledger.cutover", entity: "accounting_settings", entityId: orgId, summary: `The books start on ${longDay(day)}`, before: { cutover: before }, after: { cutover: day } });
}

/**
 * A new business: the money it has on the evening before its first day, against what the owner put in. Share capital is
 * what the licence says; the rest is money the owner can take back (owner current account). Nothing to post: null.
 */
export async function openNewBusinessTx(tx: Tx, orgId: number, userId: number, m: { bank: number; cash: number; capital: number; owner: number }): Promise<{ number: string } | null> {
  if (!(m.bank > 0 || m.cash > 0)) return null;
  const start = await ledgerStart(tx, orgId);
  if (!start) throw new UserError("Choose the day your books start first.");
  const live = await openingEntry(tx, orgId);
  if (live) throw new UserError(`Opening balances are already posted (${live.number}).`);
  const date = addDays(start, -1);
  const line = (account: string, side: "debit" | "credit", amount: number, description: string) => (amount > 0 ? [{ account, [side]: amount, description }] : []);
  const posted = await postEntry(tx, {
    orgId,
    date,
    sourceType: "opening",
    memo: `Opening balances on ${longDay(date)}`,
    createdBy: userId,
    lines: [
      ...line("bank", "debit", m.bank, "Money in the bank at the start"),
      ...line("cash", "debit", m.cash, "Cash at the start"),
      ...line("share_capital", "credit", m.capital, "Share capital"),
      ...line("owner_current", "credit", m.owner, "Money the owner put in"),
    ],
  });
  await audit(tx, { userId, orgId, action: "ledger.opening", entity: "journal_entry", entityId: posted.id, summary: `Opening balances of a new business posted as ${posted.number}`, after: m });
  return posted;
}
