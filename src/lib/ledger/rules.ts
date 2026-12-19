/**
 * Posting rules: what each document puts in the ledger. Pure functions (no database), so every rule is easy to test;
 * lib/ledger/documents.ts reads the documents and posts what these return.
 *
 * Tax codes and taxable amounts sit on the line that carries the supply (the sale or the cost), and again on the VAT
 * line with its tax, so the VAT return can add up both from the ledger.
 */
import { allocate, EXACT, fromMinor as fromMinorIn, sumMinor, toMinor as toMinorIn } from "@/lib/money";

// the rules only add up and take away document amounts: exact at three decimals, whatever the currency
const toMinor = (n: number) => toMinorIn(n, EXACT);
const fromMinor = (n: number) => fromMinorIn(n, EXACT);
import { categorySystemKey } from "./coa-templates";
import type { PostLine } from "./post";

/** What a document-level rate means on a sale of a registered company that has no line codes (an order's lines): 5% is standard-rated, 0% zero-rated. */
export const taxCodeForRate = (vatPct: number) => (vatPct > 0 ? "SR" : "ZR");
/** A purchase with no VAT on it is simply outside the return: "zero-rated" is a claim about sales. */
export const purchaseTaxCode = (vatPct: number) => (vatPct > 0 ? "SR" : "OS");

/** One sales account and VAT code of a document: lines of the same kind and code post together. */
export interface SalePart {
  lineKind: "product" | "service";
  code: string;
  net: number;
}

export interface InvoiceFacts {
  companyId: number;
  orderId: number | null;
  dealId: number | null;
  parts: SalePart[];
  vatAmount: number;
  total: number;
  number: string;
}

const salesAccount = (k: SalePart["lineKind"]) => (k === "service" ? "sales_services" : "sales_products");

/** Lines of one kind and code added up, in a fixed order (products first). A credit note groups the same way as its invoice. */
export function groupSaleParts(lines: readonly SalePart[]): SalePart[] {
  const groups = new Map<string, SalePart>();
  for (const l of [...lines].sort((a, b) => a.lineKind.localeCompare(b.lineKind))) {
    const key = `${l.lineKind}:${l.code}`;
    const g = groups.get(key);
    groups.set(key, { lineKind: l.lineKind, code: l.code, net: fromMinor(toMinor(g?.net ?? 0) + toMinor(l.net)) });
  }
  return [...groups.values()].filter((g) => g.net > 0);
}

/** Customer owes the total; we earn the net (products and services apart, each VAT code apart) and owe the VAT to the FTA. */
export function invoiceLines(i: InvoiceFacts): PostLine[] {
  const dims = { orderId: i.orderId, dealId: i.dealId };
  const lines: PostLine[] = [
    { account: "ar", debit: i.total, partyType: "customer", partyId: i.companyId, description: i.number, ...dims },
    ...i.parts.map((p) => ({ account: salesAccount(p.lineKind), credit: p.net, taxCode: p.code, taxBase: p.net, description: i.number, ...dims })),
  ];
  if (i.vatAmount > 0) lines.push({ account: "vat_output", credit: i.vatAmount, taxCode: "SR", description: i.number, ...dims });
  return lines;
}

/** A credit note gives back its own lines, on its own date, so the VAT falls in the period the credit note was issued. */
export function creditNoteLines(i: InvoiceFacts & { creditNumber: string }): PostLine[] {
  const dims = { orderId: i.orderId, dealId: i.dealId };
  const note = `${i.creditNumber} for ${i.number}`;
  const lines: PostLine[] = i.parts.map((p) => ({ account: salesAccount(p.lineKind), debit: p.net, taxCode: p.code, taxBase: -p.net, description: note, ...dims }));
  if (i.vatAmount > 0) lines.push({ account: "vat_output", debit: i.vatAmount, taxCode: "SR", description: note, ...dims });
  lines.push({ account: "ar", credit: i.total, partyType: "customer", partyId: i.companyId, description: note, ...dims });
  return lines;
}

/** An advance handed back to a customer: we no longer hold it, and the money leaves the bank or cash. */
export function customerRefundLines(p: { amount: number; companyId: number; bankLedgerAccountId: number; number: string; paymentNumber: string }): PostLine[] {
  const description = `${p.number} refund of ${p.paymentNumber}`;
  return [
    { account: "customer_advances", debit: p.amount, partyType: "customer", partyId: p.companyId, description },
    { account: p.bankLedgerAccountId, credit: p.amount, description },
  ];
}

/** A supplier hands an advance back: they no longer hold it, and the money comes into the bank or cash. */
export function supplierRefundLines(p: { amount: number; supplierId: number | null; bankLedgerAccountId: number; number: string; paymentNumber: string }): PostLine[] {
  const description = `${p.number} refund of ${p.paymentNumber}`;
  return [
    { account: p.bankLedgerAccountId, debit: p.amount, description },
    { account: "supplier_advances", credit: p.amount, partyType: "supplier", partyId: p.supplierId, description },
  ];
}

/** What is left of a receipt or voucher after what it paid: an advance. */
function advancePart(amount: number, allocations: readonly { amount: number }[]): number {
  return fromMinor(toMinor(amount) - sumMinor(allocations.map((a) => toMinor(a.amount))));
}

export interface InvoicePart {
  amount: number;
  invoiceNumber: string;
  orderId?: number | null;
  dealId?: number | null;
}

/**
 * Money received: into the bank or cash account, off what the customer owes per invoice. The rest is an advance: money we
 * hold for them, a liability until it is applied to an invoice.
 */
export function receiptLines(p: { /** Or "cheques_in_hand", for a cheque. */ bankLedgerAccountId: number | string; amount: number; companyId: number; number: string; allocations: readonly InvoicePart[] }): PostLine[] {
  const party = { partyType: "customer" as const, partyId: p.companyId };
  const rest = advancePart(p.amount, p.allocations);
  const lines: PostLine[] = [
    { account: p.bankLedgerAccountId, debit: p.amount, description: p.number },
    ...p.allocations.map((a) => ({ account: "ar", credit: a.amount, description: `${p.number} for ${a.invoiceNumber}`, orderId: a.orderId, dealId: a.dealId, ...party })),
  ];
  if (rest > 0) lines.push({ account: "customer_advances", credit: rest, description: `${p.number} advance`, ...party });
  return lines;
}

/** An advance set against an invoice: we no longer hold it, and the customer owes that much less. */
export function advanceAppliedLines(p: { amount: number; companyId: number; paymentNumber: string } & Omit<InvoicePart, "amount">): PostLine[] {
  const party = { partyType: "customer" as const, partyId: p.companyId };
  const description = `${p.paymentNumber} applied to ${p.invoiceNumber}`;
  return [
    { account: "customer_advances", debit: p.amount, description, ...party },
    { account: "ar", credit: p.amount, description, orderId: p.orderId, dealId: p.dealId, ...party },
  ];
}

/** A receipt's money taken off an invoice: the customer owes it again, and we hold it as an advance. */
export function advanceReturnedLines(p: { amount: number; companyId: number; paymentNumber: string } & Omit<InvoicePart, "amount">): PostLine[] {
  const party = { partyType: "customer" as const, partyId: p.companyId };
  const description = `${p.paymentNumber} taken off ${p.invoiceNumber}`;
  return [
    { account: "ar", debit: p.amount, description, orderId: p.orderId, dealId: p.dealId, ...party },
    { account: "customer_advances", credit: p.amount, description, ...party },
  ];
}

export interface BillFacts {
  number: string;
  supplierId: number | null;
  category: string;
  orderId: number | null;
  dealId: number | null;
  /** Net per VAT code, with VAT we account for ourselves on reverse charge and imports. */
  parts: { code: string; net: number; selfAssessed: number; /** VAT charged on this code's lines (the return box follows the code). */ tax?: number; /** How much of `net` is stock items coming onto the shelf: an asset, not a cost yet. */ stock?: number }[];
  vatAmount: number;
  total: number;
}

/**
 * The bill's VAT split over the codes that charged it (by what each charged), so VAT on imports or fixed assets is
 * reported in its own return box; with no code charging any, it is standard-rated (SR).
 */
function vatByCode(parts: BillFacts["parts"], vatAmount: number): { code: string; amount: number }[] {
  const charged = parts.filter((p) => (p.tax ?? 0) > 0);
  if (charged.length <= 1) return [{ code: charged[0]?.code ?? "SR", amount: vatAmount }];
  const shares = allocate(toMinor(vatAmount), charged.map((p) => toMinor(p.tax as number)));
  return charged.map((p, i) => ({ code: p.code, amount: fromMinor(shares[i]) }));
}

/**
 * The one rule for goods. A line of a stock item is Inventory at what it cost, and becomes cost of goods sold when it is
 * sold, at average cost (stock-docs.ts). Everything else on a bill is a cost on the day of the bill: goods typed by hand
 * in cost of goods sold, the rest in the account of its category. A company that keeps no item stock values its shelf at
 * month or year end instead (closingStockLines).
 */
export const billCostAccount = (b: Pick<BillFacts, "category">): string => categorySystemKey(b.category);

/** The cost per VAT code, the VAT we reclaim, and reverse-charge VAT: owed and reclaimed by us alone, the supplier sees none of it. */
function costAndVatLines(b: BillFacts): PostLine[] {
  const dims = { orderId: b.orderId, dealId: b.dealId };
  const lines: PostLine[] = b.parts.flatMap((p) => {
    const stock = toMinor(p.stock ?? 0);
    const cost = toMinor(p.net) - stock;
    const line = (account: string, minor: number): PostLine => ({ ...onSide(account, fromMinor(minor), b.number), taxCode: p.code, taxBase: fromMinor(minor), ...dims });
    return [...(stock ? [line("inventory", stock)] : []), ...(cost ? [line(billCostAccount(b), cost)] : [])];
  });
  if (b.vatAmount > 0) for (const v of vatByCode(b.parts, b.vatAmount)) if (v.amount > 0) lines.push({ account: "vat_input", debit: v.amount, taxCode: v.code, description: b.number, ...dims });
  for (const p of b.parts) {
    if (p.selfAssessed <= 0) continue;
    lines.push({ account: "vat_input_rc", debit: p.selfAssessed, taxCode: p.code, description: b.number, ...dims });
    lines.push({ account: "vat_output_rc", credit: p.selfAssessed, taxCode: p.code, description: b.number, ...dims });
  }
  return lines;
}

/** A supplier bill: the cost (and the VAT we reclaim) against what we owe the supplier. */
export function billLines(b: BillFacts): PostLine[] {
  return [...costAndVatLines(b), { account: "ap", credit: b.total, partyType: "supplier", partyId: b.supplierId, description: b.number, orderId: b.orderId, dealId: b.dealId }];
}

/** An expense paid on the spot: the cost and VAT, straight out of the bank or cash. */
export function expenseLines(b: BillFacts & { bankLedgerAccountId: number }): PostLine[] {
  return [...costAndVatLines(b), { account: b.bankLedgerAccountId, credit: b.total, description: b.number }];
}

export interface DebitNoteFacts {
  number: string;
  billNumber: string;
  supplierId: number | null;
  category: string;
  orderId: number | null;
  dealId: number | null;
  parts: { code: string; net: number; selfAssessed: number }[];
  vatAmount: number;
  total: number;
}

/**
 * A debit note takes a bill back: we owe less, the cost and the VAT we reclaim fall, on the note's own date. Stock items
 * that go back leave Inventory at their average cost in an entry of their own (stock-docs.ts), against the same cost account.
 */
export function debitNoteLines(d: DebitNoteFacts): PostLine[] {
  const dims = { orderId: d.orderId, dealId: d.dealId };
  const description = `${d.number} for ${d.billNumber}`;
  const lines: PostLine[] = [{ account: "ap", debit: d.total, partyType: "supplier", partyId: d.supplierId, description, ...dims }];
  for (const p of d.parts) if (p.net > 0) lines.push({ account: billCostAccount(d), credit: p.net, taxCode: p.code, taxBase: -p.net, description, ...dims });
  if (d.vatAmount > 0) for (const v of vatByCode(d.parts, d.vatAmount)) if (v.amount > 0) lines.push({ account: "vat_input", credit: v.amount, taxCode: v.code, description, ...dims });
  for (const p of d.parts) {
    if (p.selfAssessed <= 0) continue;
    lines.push({ account: "vat_output_rc", debit: p.selfAssessed, taxCode: p.code, description, ...dims });
    lines.push({ account: "vat_input_rc", credit: p.selfAssessed, taxCode: p.code, description, ...dims });
  }
  return lines;
}

/** Paying a supplier: off what we owe them per bill, out of the bank or cash. The rest is an advance: money they hold for us. */
export function supplierPaymentLines(p: { /** Or "cheques_issued", for a cheque. */ bankLedgerAccountId: number | string; amount: number; supplierId: number | null; number: string; allocations: readonly { amount: number; billNumber: string }[] }): PostLine[] {
  const party = { partyType: "supplier" as const, partyId: p.supplierId };
  const rest = advancePart(p.amount, p.allocations);
  const lines: PostLine[] = p.allocations.map((a) => ({ account: "ap", debit: a.amount, description: `${p.number} for ${a.billNumber}`, ...party }));
  if (rest > 0) lines.push({ account: "supplier_advances", debit: rest, description: `${p.number} advance`, ...party });
  lines.push({ account: p.bankLedgerAccountId, credit: p.amount, description: p.number });
  return lines;
}

/** An advance to a supplier set against a bill. */
export function supplierAdvanceAppliedLines(p: { amount: number; supplierId: number | null; paymentNumber: string; billNumber: string }): PostLine[] {
  const party = { partyType: "supplier" as const, partyId: p.supplierId };
  const description = `${p.paymentNumber} applied to ${p.billNumber}`;
  return [
    { account: "ap", debit: p.amount, description, ...party },
    { account: "supplier_advances", credit: p.amount, description, ...party },
  ];
}

/** A voucher's money taken off a bill: we owe the bill again, and the supplier holds the money as an advance. */
export function supplierAdvanceReturnedLines(p: { amount: number; supplierId: number | null; paymentNumber: string; billNumber: string }): PostLine[] {
  const party = { partyType: "supplier" as const, partyId: p.supplierId };
  const description = `${p.paymentNumber} taken off ${p.billNumber}`;
  return [
    { account: "supplier_advances", debit: p.amount, description, ...party },
    { account: "ap", credit: p.amount, description, ...party },
  ];
}

/** Where a cheque stands until the bank has it: what we hold, or what our bank still has to pay. */
export const chequeAccount = (direction: "in" | "out") => (direction === "in" ? "cheques_in_hand" : "cheques_issued");

/** A customer's cheque deposited, or our own cheque paid by the bank: now the money is in, or out of, the account. */
export function chequeClearedLines(c: { direction: "in" | "out"; amount: number; bankLedgerAccountId: number; description: string }): PostLine[] {
  const { amount, description } = c;
  return c.direction === "in"
    ? [
        { account: c.bankLedgerAccountId, debit: amount, description },
        { account: chequeAccount("in"), credit: amount, description },
      ]
    : [
        { account: chequeAccount("out"), debit: amount, description },
        { account: c.bankLedgerAccountId, credit: amount, description },
      ];
}

/**
 * Money between our own accounts, or between the company and its owner, or interest from the bank. Only the interest is
 * income: owner money is equity or a loan, and a transfer changes nothing but the place.
 */
export function bankMoveLines(m: { kind: "transfer" | "owner_in" | "owner_out" | "interest"; amount: number; from: number | null; to: number | null; ownerAccount: string | null; description: string }): PostLine[] {
  const { amount, description } = m;
  const into = m.kind === "owner_out" ? m.ownerAccount : m.to;
  const outOf = m.kind === "transfer" || m.kind === "owner_out" ? m.from : m.kind === "owner_in" ? m.ownerAccount : "other_income";
  if (into == null || outOf == null) throw new Error("A bank move needs two sides");
  return [
    { account: into, debit: amount, description },
    { account: outOf, credit: amount, description },
  ];
}

/** A line on whichever side an amount needs: a negative debit is a credit. */
const onSide = (account: string, debit: number, description: string): PostLine => (debit >= 0 ? { account, debit, description } : { account, credit: -debit, description });

/**
 * Filing a VAT return empties the four VAT accounts of that period into what is payable to the FTA (or refundable, which
 * leaves that account in debit). Null when the return is nil.
 */
export function vatSettlementLines(v: { outputStandard: number; outputSelfAssessed: number; inputStandard: number; inputSelfAssessed: number; payable: number }, description: string): PostLine[] | null {
  const lines = [onSide("vat_output", v.outputStandard, description), onSide("vat_output_rc", v.outputSelfAssessed, description), onSide("vat_input", -v.inputStandard, description), onSide("vat_input_rc", -v.inputSelfAssessed, description), onSide("vat_payable", -v.payable, description)].filter((l) => (l.debit ?? l.credit ?? 0) !== 0);
  return lines.length ? lines : null;
}

/** VAT paid to the FTA, or a refund received from it. */
export function vatPaymentLines(p: { amount: number; bankLedgerAccountId: number; description: string }): PostLine[] {
  const abs = Math.abs(p.amount);
  return p.amount >= 0
    ? [
        { account: "vat_payable", debit: abs, description: p.description },
        { account: p.bankLedgerAccountId, credit: abs, description: p.description },
      ]
    : [
        { account: p.bankLedgerAccountId, debit: abs, description: p.description },
        { account: "vat_payable", credit: abs, description: p.description },
      ];
}

/**
 * Valuing the shelf at month or year end, for a company that keeps no item stock. Its goods were a cost when they were
 * bought, so stock still on the shelf is taken out of cost of goods sold, and stock used since the last count goes back
 * in: Inventory becomes exactly what was counted. Null when they already agree.
 */
export function closingStockLines(bookValue: number, counted: number, description: string): PostLine[] | null {
  const diff = toMinor(bookValue) - toMinor(counted);
  if (diff === 0) return null;
  const amount = fromMinor(Math.abs(diff));
  return diff > 0
    ? [
        { account: "cogs", debit: amount, description },
        { account: "inventory", credit: amount, description },
      ]
    : [
        { account: "inventory", debit: amount, description },
        { account: "cogs", credit: amount, description },
      ];
}

/* ---------- stock items: Inventory at average cost ---------- */

type StockDims = { orderId?: number | null; dealId?: number | null };

/**
 * Lines of a bill that became stock items after it was posted: their cost leaves the account the bill put it in and
 * becomes Inventory. No VAT code: the bill's own entry already reported it.
 */
export function stockReceiptLines(p: { parts: readonly { amount: number; fromAccount: string }[]; description: string } & StockDims): PostLine[] | null {
  const dims = { orderId: p.orderId ?? null, dealId: p.dealId ?? null };
  const byAccount = new Map<string, number>();
  for (const x of p.parts) byAccount.set(x.fromAccount, (byAccount.get(x.fromAccount) ?? 0) + toMinor(x.amount));
  const total = sumMinor([...byAccount.values()]);
  if (total <= 0) return null;
  return [
    { account: "inventory", debit: fromMinor(total), description: p.description, ...dims },
    ...[...byAccount.entries()].filter(([, v]) => v > 0).map(([account, v]) => ({ account, credit: fromMinor(v), description: p.description, ...dims })),
  ];
}

/**
 * Stock items leaving at their average cost: sold (cost of goods sold), sent back to the supplier, or given a cost later (settle).
 * `to` is the account the cost goes to; null when there is nothing to post.
 */
export function stockOutLines(p: { amount: number; to?: string; description: string } & StockDims): PostLine[] | null {
  if (!(toMinor(p.amount) > 0)) return null;
  const dims = { orderId: p.orderId ?? null, dealId: p.dealId ?? null };
  return [
    { account: p.to ?? "cogs", debit: p.amount, description: p.description, ...dims },
    { account: "inventory", credit: p.amount, description: p.description, ...dims },
  ];
}

/** Items coming back from a customer: their cost leaves cost of goods sold and is stock again. */
export function stockBackLines(p: { amount: number; description: string } & StockDims): PostLine[] | null {
  if (!(toMinor(p.amount) > 0)) return null;
  const dims = { orderId: p.orderId ?? null, dealId: p.dealId ?? null };
  return [
    { account: "inventory", debit: p.amount, description: p.description, ...dims },
    { account: "cogs", credit: p.amount, description: p.description, ...dims },
  ];
}

/** A stock adjustment: what came in and what went out, against its offset account. */
export function stockAdjustLines(p: { valueIn: number; valueOut: number; offset: string; description: string }): PostLine[] | null {
  const lines: PostLine[] = [];
  if (toMinor(p.valueIn) > 0) lines.push({ account: "inventory", debit: p.valueIn, description: p.description }, { account: p.offset, credit: p.valueIn, description: p.description });
  if (toMinor(p.valueOut) > 0) lines.push({ account: p.offset, debit: p.valueOut, description: p.description }, { account: "inventory", credit: p.valueOut, description: p.description });
  return lines.length ? lines : null;
}

/**
 * The count that starts item stock: Inventory becomes exactly what was counted. What the books held before (the old
 * system's balance, or the last valuation of the shelf) counts towards it; only the difference needs an account.
 */
export function openingStockLines(p: { counted: number; inBooks: number; offset: string; description: string }): PostLine[] | null {
  const diff = fromMinor(toMinor(p.counted) - toMinor(p.inBooks));
  return diff === 0 ? null : [onSide("inventory", diff, p.description), onSide(p.offset, -diff, p.description)];
}
