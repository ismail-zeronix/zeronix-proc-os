"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { audit } from "@/lib/audit";
import { MOVE_KINDS, MOVE_LABELS, OWNER_ACCOUNTS } from "@/lib/bank-moves";
import { dubaiToday } from "@/lib/dates";
import { takeNumber } from "@/lib/doc-numbers";
import { dropMatches, liveEntries } from "@/lib/ledger/bank-matches";
import { assertInLedgerPeriod, pickPaymentAccount, postBankMove, postChequeDoc, reverseDocument } from "@/lib/ledger/documents";
import { money } from "@/lib/money";
import { companyBook, currentOrgId, setTxOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { parseInput, UserError } from "@/lib/user-error";
import { dayString, toAmount } from "@/lib/validation";
import { voidReceipt, voidVoucher } from "@/lib/void-payments";

const id = z.number().int().positive();
const day = dayString("Pick a valid date");
const why = (message: string) => z.string().trim().min(3, message).max(300);
/** Money shows on many pages: the lists, the homes, the customer and the menu. */
const refresh = () => revalidatePath("/", "layout");

const moveSchema = z
  .object({
    kind: z.enum(MOVE_KINDS),
    movedOn: day,
    amount: z.number().positive("Enter an amount above zero").max(1e10).transform(toAmount),
    fromAccountId: id.nullable().default(null),
    toAccountId: id.nullable().default(null),
    ownerAccount: z.enum(OWNER_ACCOUNTS).default("owner_current"),
    reference: z.string().trim().max(120).default(""),
    notes: z.string().trim().max(300).default(""),
  })
  .superRefine((d, ctx) => {
    const say = (message: string) => ctx.addIssue({ code: "custom", message });
    if ((d.kind === "transfer" || d.kind === "owner_out") && !d.fromAccountId) say("Pick the account the money leaves.");
    if (d.kind !== "owner_out" && !d.toAccountId) say("Pick the account the money goes into.");
    if (d.kind === "transfer" && d.fromAccountId === d.toAccountId) say("Pick two different accounts.");
    if (d.kind === "owner_out" && d.ownerAccount === "share_capital") say("Share capital is not taken out like this: ask your accountant.");
  });
export type BankMoveInput = z.input<typeof moveSchema>;

/** Our own accounts named in an entry: there, switched on, and by name for the history. */
async function ownAccounts(tx: Tx, orgId: number, ids: readonly (number | null)[]): Promise<Map<number, string>> {
  const wanted = ids.filter((x): x is number => !!x);
  const b = schema.bankAccounts;
  const rows = await tx.select({ id: b.id, name: b.name, isActive: b.isActive }).from(b).where(and(eq(b.organizationId, orgId), inArray(b.id, wanted)));
  if (rows.length !== new Set(wanted).size) throw new UserError("That bank or cash account no longer exists.");
  const off = rows.find((r) => !r.isActive);
  if (off) throw new UserError(`${off.name} is switched off.`);
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Money between our accounts, owner money in or out, or interest from the bank. */
export async function createBankMove(input: BankMoveInput) {
  const me = await assertCan("bank.make");
  const d = parseInput(moveSchema, input);
  if (d.movedOn > dubaiToday()) throw new UserError("The date cannot be in the future.");
  const orgId = await currentOrgId();
  const book = await companyBook();
  // only the sides this kind has are kept
  const from = d.kind === "transfer" || d.kind === "owner_out" ? d.fromAccountId : null;
  const to = d.kind === "owner_out" ? null : d.toAccountId;
  const owner = d.kind === "owner_in" || d.kind === "owner_out" ? d.ownerAccount : null;
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    await assertInLedgerPeriod(tx, orgId, d.movedOn);
    const names = await ownAccounts(tx, orgId, [from, to]);
    const number = await takeNumber(tx, "bank_move", d.movedOn);
    const [m] = await tx
      .insert(schema.bankMoves)
      .values({ number, kind: d.kind, movedOn: d.movedOn, amount: d.amount, fromAccountId: from, toAccountId: to, ownerAccount: owner, reference: d.reference, notes: d.notes, createdBy: me.id })
      .returning({ id: schema.bankMoves.id });
    await postBankMove(tx, orgId, m.id, me.id);
    const where = [from && `from ${names.get(from)}`, to && `to ${names.get(to)}`].filter(Boolean).join(" ");
    await audit(tx, { userId: me.id, action: "bank_move.create", entity: "bank_move", entityId: m.id, summary: `${number}: ${MOVE_LABELS[d.kind]}, ${money(d.amount, book)} ${where}`, after: { number, ...d } });
    return { id: m.id, number };
  });
  refresh();
  return r;
}

/** An entry made by mistake: kept and crossed out, and its effect undone. */
export async function cancelBankMove(moveId: number, reason: string) {
  const me = await assertCan("bank.cancel");
  const said = parseInput(why("Say why it is cancelled"), reason);
  const orgId = await currentOrgId();
  const book = await companyBook();
  const M = schema.bankMoves;
  await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const [m] = await tx.select().from(M).where(eq(M.id, moveId)).for("update");
    if (!m) throw new UserError("That entry no longer exists.");
    if (m.voidedAt) throw new UserError(`${m.number} is already cancelled.`);
    await assertInLedgerPeriod(tx, orgId, m.movedOn);
    await tx.update(M).set({ voidedAt: new Date(), voidReason: said }).where(eq(M.id, m.id));
    await reverseDocument(tx, orgId, "bank_move", m.id, `${m.number} cancelled: ${said}`, me.id);
    await audit(tx, { userId: me.id, action: "bank_move.cancel", entity: "bank_move", entityId: m.id, summary: `${m.number} (${money(m.amount, book)}) cancelled: ${said}`, before: { amount: m.amount, movedOn: m.movedOn } });
  });
  refresh();
}

/* ---------- cheques ---------- */

const C = schema.cheques;

/** The cheque, held for this change, with the payment it belongs to. */
async function lockCheque(tx: Tx, chequeId: number) {
  const [c] = await tx.select().from(C).where(eq(C.id, chequeId)).for("update");
  if (!c) throw new UserError("That cheque no longer exists.");
  const [p] =
    c.direction === "in"
      ? await tx.select({ number: schema.payments.number, paidOn: schema.payments.paidOn }).from(schema.payments).where(eq(schema.payments.id, c.paymentId as number))
      : await tx.select({ number: schema.supplierPayments.number, paidOn: schema.supplierPayments.paidOn }).from(schema.supplierPayments).where(eq(schema.supplierPayments.id, c.supplierPaymentId as number));
  return { c, p };
}

const clearSchema = z.object({ on: day, bankAccountId: id.nullable().optional() });

/** A customer's cheque deposited in one of our accounts, or our own cheque that the bank has paid. Not before the date on it. */
export async function clearCheque(chequeId: number, input: z.input<typeof clearSchema>) {
  const me = await assertCan("bank.make");
  const d = parseInput(clearSchema, input);
  if (d.on > dubaiToday()) throw new UserError("The date cannot be in the future.");
  const orgId = await currentOrgId();
  const book = await companyBook();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const { c, p } = await lockCheque(tx, chequeId);
    const deposit = c.direction === "in";
    if (c.status !== "held") throw new UserError(`Cheque ${c.number} is not ${deposit ? "in hand" : "waiting"} any more.`);
    if (d.on < c.dueOn) throw new UserError(`The date on the cheque is ${longDay(c.dueOn)}: the bank does not take it before that day.`);
    if (d.on < p.paidOn) throw new UserError(`${p.number} is dated ${longDay(p.paidOn)}: pick that day or a later one.`);
    await assertInLedgerPeriod(tx, orgId, d.on);
    // our own cheque is paid from the account it is drawn on
    const bankAccountId = deposit ? await pickPaymentAccount(tx, orgId, d.bankAccountId, "cheque") : (c.bankAccountId as number);
    await tx.update(C).set({ status: "cleared", clearedOn: d.on, bankAccountId }).where(eq(C.id, c.id));
    await postChequeDoc(tx, orgId, c.id, me.id);
    await audit(tx, { userId: me.id, action: "cheque.clear", entity: "cheque", entityId: c.id, summary: `Cheque ${c.number} (${p.number}, ${money(c.amount, book)}) ${deposit ? "deposited" : "paid by the bank"} on ${longDay(d.on)}`, after: { clearedOn: d.on, bankAccountId } });
    return { number: c.number };
  });
  refresh();
  return r;
}

/** Marked by mistake: the cheque is in hand again, and the bank is as it was. */
export async function unclearCheque(chequeId: number) {
  const me = await assertCan("bank.cancel");
  const orgId = await currentOrgId();
  await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const { c, p } = await lockCheque(tx, chequeId);
    if (c.status !== "cleared") throw new UserError(`Cheque ${c.number} is not at the bank.`);
    await tx
      .update(C)
      .set({ status: "held", clearedOn: null, bankAccountId: c.direction === "in" ? null : c.bankAccountId })
      .where(eq(C.id, c.id));
    for (const e of await liveEntries(tx, "cheque", c.id)) await dropMatches(tx, e.id);
    await reverseDocument(tx, orgId, "cheque", c.id, `cheque ${c.number} taken back`, me.id);
    await audit(tx, { userId: me.id, action: "cheque.unclear", entity: "cheque", entityId: c.id, summary: `Cheque ${c.number} (${p.number}) taken back: marked by mistake`, before: { clearedOn: c.clearedOn } });
  });
  refresh();
}

const returnSchema = z.object({ on: day, reason: why("Say why the bank returned it") });

/**
 * The bank returned the cheque: the money leaves the account again and the payment is undone, both on that day, so the
 * invoice (or the bill) is owed again. The bank's fee is entered apart, as a bank charge.
 */
export async function returnCheque(chequeId: number, input: z.input<typeof returnSchema>) {
  const me = await assertCan("bank.cancel");
  const d = parseInput(returnSchema, input);
  if (d.on > dubaiToday()) throw new UserError("The date cannot be in the future.");
  const orgId = await currentOrgId();
  const book = await companyBook();
  const r = await db.transaction(async (tx) => {
    await setTxOrg(tx, orgId);
    const { c, p } = await lockCheque(tx, chequeId);
    if (c.status !== "cleared") throw new UserError(`Cheque ${c.number} is not at the bank. If it never went there, void ${p.number} instead.`);
    if (d.on < (c.clearedOn as string)) throw new UserError(`It went to the bank on ${longDay(c.clearedOn as string)}: it cannot come back before that day.`);
    await tx.update(C).set({ status: "returned", returnedOn: d.on, returnReason: d.reason }).where(eq(C.id, c.id));
    const because = { why: `cheque ${c.number} returned: ${d.reason}`, userId: me.id, on: d.on };
    if (c.direction === "in") await voidReceipt(tx, orgId, c.paymentId as number, because);
    else await voidVoucher(tx, orgId, c.supplierPaymentId as number, because);
    await reverseDocument(tx, orgId, "cheque", c.id, because.why, me.id, d.on);
    await audit(tx, { userId: me.id, action: "cheque.return", entity: "cheque", entityId: c.id, summary: `Cheque ${c.number} (${p.number}, ${money(c.amount, book)}) returned on ${longDay(d.on)}: ${d.reason}`, after: { returnedOn: d.on, reason: d.reason } });
    return { number: c.number, payment: p.number };
  });
  refresh();
  return r;
}
