import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "@/lib/audit";
import type { Access } from "@/lib/auth/session";
import { ledgerStart } from "@/lib/ledger/documents";
import { buildOpening, type OpeningPlan } from "@/lib/ledger/opening";
import { advancesAt, openingEntry, partyBalancesAt } from "@/lib/ledger/opening-data";
import { postEntry } from "@/lib/ledger/post";
import { ensureLedger } from "@/lib/ledger/setup";
import { exact, fromMilli, money, toMilli } from "@/lib/money";
import { orgBook, withOrg } from "@/lib/org";
import { addDays, longDay } from "@/lib/quotation";
import type { Tx } from "@/lib/tx";
import { UserError } from "@/lib/user-error";
import type { CheckedRow, TbOut } from "./check";
import { checkBatch, type Batch } from "./load";

/**
 * The last step of moving from another system: the old trial balance against what was brought in. When all of it agrees
 * the opening entry is posted; a difference must be accepted by a person, goes to Opening balance equity and stays in
 * sight there.
 */

export interface Agreement {
  key: "trial" | "customers" | "suppliers" | "stock";
  label: string;
  /** Where the two figures come from. */
  leftLabel: string;
  rightLabel: string;
  left: number;
  right: number;
  difference: number;
  /** Nothing to compare yet, and it does not have to be: stock can be counted after the balances are in. */
  waiting?: string;
}

export interface OpeningState {
  start: string | null;
  posted: { id: number; number: string; date: string; total: number } | null;
  /** The trial balance that was brought in and is not booked yet. */
  batchId: number | null;
  agreements: Agreement[];
  /** What opening balance equity holds now. */
  equity: number;
}

type TbRow = Omit<TbOut, "code"> & { code?: string };

async function accountIds(tx: Tx, orgId: number) {
  await ensureLedger(tx, orgId);
  const A = schema.ledgerAccounts;
  const list = await tx.select({ id: A.id, key: A.systemKey }).from(A).where(eq(A.organizationId, orgId));
  const idOf = (k: string) => {
    const a = list.find((x) => x.key === k);
    if (!a) throw new UserError(`The books have no "${k}" account.`);
    return a.id;
  };
  return { ar: idOf("ar"), ap: idOf("ap"), customerAdvances: idOf("customer_advances"), supplierAdvances: idOf("supplier_advances"), equity: idOf("opening_equity"), inventory: idOf("inventory") };
}

async function stockCount(tx: Tx, orgId: number): Promise<{ start: string | null; value: number }> {
  const S = schema.accountingSettings;
  const A = schema.stockAdjustments;
  const [s] = await tx.select({ start: S.stockStart }).from(S).where(eq(S.organizationId, orgId));
  const [v] = await tx
    .select({ v: sql<number>`coalesce(sum(${A.totalValue}), 0)::float` })
    .from(A)
    .where(and(eq(A.organizationId, orgId), eq(A.kind, "opening"), eq(A.status, "posted")));
  return { start: s?.start ?? null, value: exact(v.v) };
}

/** The entry these rows make with the papers that are here. Inventory meets the opening count in opening balance equity. */
async function planOf(tx: Tx, orgId: number, start: string, rows: readonly TbRow[]): Promise<{ plan: OpeningPlan; stock: { start: string | null; value: number; old: number } }> {
  const ids = await accountIds(tx, orgId);
  const stock = await stockCount(tx, orgId);
  const net = (r: TbRow) => toMilli(r.debit) - toMilli(r.credit);
  const goods = rows.filter((r) => r.accountId === ids.inventory);
  const old = fromMilli(goods.reduce((s, r) => s + net(r), 0));
  if (stock.start && stock.start !== start && old !== 0)
    throw new UserError(`"${goods[0].name}": stock was counted on ${longDay(stock.start)}, before these balances were posted. Put this line on Cost of goods sold, or undo the stock start first.`);
  const [balances, advances] = [await partyBalancesAt(tx, start), await advancesAt(tx, start)];
  const plan = buildOpening({
    // the opening count already put the goods in Inventory against opening balance equity, on this very day
    rows: stock.start ? rows.map((r) => (r.accountId === ids.inventory ? { ...r, accountId: ids.equity } : r)) : rows,
    accounts: ids,
    customers: balances.customers,
    suppliers: balances.suppliers,
    customerAdvances: advances.customers,
    supplierAdvances: advances.suppliers,
  });
  return { plan, stock: { ...stock, old } };
}

/** What disagrees, in the order it is shown. `stocked`: the company keeps stock by item. */
function agreementsOf(rows: readonly TbRow[], { plan, stock }: Awaited<ReturnType<typeof planOf>>, stocked: boolean, papers: { customers: number; suppliers: number }): Agreement[] {
  const sum = (k: "debit" | "credit") => fromMilli(rows.reduce((s, r) => s + toMilli(r[k]), 0));
  const list: Agreement[] = [
    { key: "trial", label: "The trial balance itself", leftLabel: "Debit", rightLabel: "Credit", left: sum("debit"), right: sum("credit"), difference: plan.trial },
    { key: "customers", label: "What customers owe you", leftLabel: "Trial balance", rightLabel: "Open invoices less advances", left: exact(papers.customers + plan.customers), right: papers.customers, difference: plan.customers },
    { key: "suppliers", label: "What you owe suppliers", leftLabel: "Trial balance", rightLabel: "Open bills less advances", left: exact(papers.suppliers + plan.suppliers), right: papers.suppliers, difference: plan.suppliers },
  ];
  if (stocked && (stock.start || stock.old !== 0))
    list.push({
      key: "stock",
      label: "Stock",
      leftLabel: "Trial balance",
      rightLabel: "Counted here",
      left: stock.old,
      right: stock.value,
      difference: stock.start ? exact(stock.old - stock.value) : 0,
      ...(stock.start ? {} : { waiting: "Not counted yet. Bring in your stock first; afterwards works too." }),
    });
  return list;
}

async function comparison(tx: Tx, orgId: number, start: string, rows: readonly TbRow[], stocked: boolean): Promise<{ plan: OpeningPlan; agreements: Agreement[] }> {
  const made = await planOf(tx, orgId, start, rows);
  const total = (l: readonly { amount: number }[]) => l.reduce((s, x) => s + toMilli(x.amount), 0);
  const [b, a] = [await partyBalancesAt(tx, start), await advancesAt(tx, start)];
  const papers = { customers: fromMilli(total(b.customers) - total(a.customers)), suppliers: fromMilli(total(b.suppliers) - total(a.suppliers)) };
  return { plan: made.plan, agreements: agreementsOf(rows, made, stocked, papers) };
}

/** The rows of the trial balance that was brought in, on the accounts that were chosen. */
async function trialRows(tx: Tx, access: Access): Promise<{ batchId: number; rows: TbOut[] } | null> {
  const B = schema.importBatches;
  const [b] = await tx
    .select()
    .from(B)
    .where(and(eq(B.organizationId, access.orgId), eq(B.kind, "trial_balance"), eq(B.status, "done")))
    .orderBy(desc(B.id))
    .limit(1);
  if (!b) return null;
  const { rows } = await checkBatch(tx, access, b as Batch);
  return { batchId: b.id, rows: (rows as CheckedRow<TbOut>[]).map((r) => r.out).filter((x): x is TbOut => !!x) };
}

async function equityNow(tx: Tx, orgId: number): Promise<number> {
  const r = await tx.execute<{ b: number }>(sql`
    SELECT coalesce(sum(l.credit - l.debit), 0)::float AS b FROM journal_lines l JOIN accounts a ON a.id = l.account_id
    WHERE l.organization_id = ${orgId} AND a.system_key = 'opening_equity'`);
  return exact(r.rows[0].b);
}

export async function openingState(tx: Tx, access: Access): Promise<OpeningState> {
  const { orgId } = access;
  const start = await ledgerStart(tx, orgId);
  const posted = await openingEntry(tx, orgId);
  const equity = await equityNow(tx, orgId);
  const tb = posted || !start ? null : await trialRows(tx, access);
  const agreements = tb ? (await comparison(tx, orgId, start!, tb.rows, access.features.has("stock"))).agreements : [];
  return { start, posted, batchId: tb?.batchId ?? null, agreements, equity };
}

/** Posts the one opening entry of these rows and the papers here. With a difference only when somebody `accept`s it. */
export async function postOpeningTx(tx: Tx, orgId: number, userId: number, rows: readonly TbRow[], o: { accept: boolean; stocked: boolean }): Promise<{ id: number; number: string } & Pick<OpeningPlan, "trial" | "customers" | "suppliers">> {
  const start = await ledgerStart(tx, orgId);
  if (!start) throw new UserError("Choose the day your books start first.");
  const live = await openingEntry(tx, orgId);
  if (live) throw new UserError(`Opening balances are already posted (${live.number}). Reverse that entry first to post them again.`);
  const { plan, agreements } = await comparison(tx, orgId, start, rows, o.stocked);
  const off = agreements.filter((a) => a.difference !== 0);
  const book = await orgBook(orgId);
  if (off.length && !o.accept) throw new UserError(`Not everything agrees yet: ${off.map((a) => `${a.label.toLowerCase()} (${money(Math.abs(a.difference), book)})`).join(", ")}.`);
  const date = addDays(start, -1);
  const posted = await postEntry(tx, { orgId, date, sourceType: "opening", memo: `Opening balances on ${longDay(date)}`, createdBy: userId, lines: plan.lines });
  await audit(tx, {
    userId,
    orgId,
    action: "ledger.opening",
    entity: "journal_entry",
    entityId: posted.id,
    summary: `Opening balances posted as ${posted.number}${off.length ? `, with differences accepted: ${off.map((a) => `${a.label} ${money(a.difference, book)}`).join(", ")}` : ""}`,
    after: { lines: rows.length, trial: plan.trial, customers: plan.customers, suppliers: plan.suppliers },
  });
  return { id: posted.id, number: posted.number, trial: plan.trial, customers: plan.customers, suppliers: plan.suppliers };
}

/** Books the trial balance that was brought in. */
export async function postOpening(access: Access, accept: boolean): Promise<{ number: string }> {
  return withOrg(access.orgId, async (tx) => {
    const tb = await trialRows(tx, access);
    if (!tb) throw new UserError("Bring in the trial balance of your old system first.");
    return postOpeningTx(tx, access.orgId, access.user.id, tb.rows, { accept, stocked: access.features.has("stock") });
  });
}
