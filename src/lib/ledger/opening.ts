/**
 * Opening balances, with no database: which of our accounts each line of the old system's trial balance is, and the one
 * opening entry made of it. lib/import-center/agreement.ts feeds it the open papers and the opening count.
 */
import { fromMilli, sumMinor, toMilli } from "@/lib/money";
import type { PostLine } from "./post";

export interface AccountLite {
  id: number;
  code: string;
  name: string;
  systemKey: string | null;
}

/** Names in other systems that mean one of our system accounts. First match wins. */
const HINTS: [RegExp, string][] = [
  [/advances? from customer|customer (advance|deposit)|unearned|ايرادات مقدمة/i, "customer_advances"],
  [/advances? to supplier|supplier advance|vendor advance|advances? paid/i, "supplier_advances"],
  [/accounts? receivable|debtors|trade receivable|^customers$|العملاء|المدينون/i, "ar"],
  [/accounts? payable|creditors|trade payable|^suppliers$|الموردون|الموردين|الدائنون/i, "ap"],
  [/input vat|vat (input|receivable|recoverable)|tax receivable/i, "vat_input"],
  [/output vat|vat output/i, "vat_output"],
  [/vat payable|tax payable|vat control/i, "vat_payable"],
  [/inventory|stock/i, "inventory"],
  [/petty cash/i, "petty_cash"],
  [/undeposited|cash in hand|^cash$/i, "cash"],
  [/retained earnings/i, "retained_earnings"],
  [/opening balance (offset|adjustment|equity)/i, "opening_equity"],
  [/drawings|owner'?s? (equity|current|drawing)/i, "owner_current"],
  [/capital/i, "share_capital"],
  [/cost of goods sold|cost of sales|cogs/i, "cogs"],
  [/prepaid/i, "prepaid"],
  [/deposit/i, "deposits"],
  [/salar(y|ies) payable/i, "salaries_payable"],
  [/end of service|gratuity/i, "eosb"],
  [/bank charge/i, "exp_bank"],
  [/rent/i, "exp_rent"],
  [/salar|wage/i, "exp_salaries"],
  [/discount/i, "sales_returns"],
  [/sales|revenue|income from/i, "sales_products"],
  [/bank|current account|enbd|adcb|mashreq|fab\b|rakbank|cbd\b|adib|dib\b/i, "bank"],
];

/** Our account for a line of the old trial balance: what was picked last time, then the same code or name, then a known name. */
export function suggestAccount(row: { name: string; code: string }, accounts: readonly AccountLite[], saved: Record<string, number> = {}): number | null {
  const remembered = saved[row.name];
  if (remembered && accounts.some((a) => a.id === remembered)) return remembered;
  const lower = row.name.toLowerCase();
  const byName = accounts.find((a) => a.name.toLowerCase() === lower);
  if (byName) return byName.id;
  if (row.code) {
    const byCode = accounts.find((a) => a.code === row.code);
    if (byCode) return byCode.id;
  }
  for (const [re, key] of HINTS) {
    if (re.test(row.name)) {
      const a = accounts.find((x) => x.systemKey === key);
      if (a) return a.id;
    }
  }
  return null;
}

export interface PartyBalance {
  id: number;
  name: string;
  /** What customers owe, what we owe suppliers, or what was paid in advance: always above zero. */
  amount: number;
}

export interface OpeningAccounts {
  ar: number;
  ap: number;
  customerAdvances: number;
  supplierAdvances: number;
  equity: number;
}

export interface OpeningPlan {
  lines: PostLine[];
  /** Debits less credits of the trial balance itself. */
  trial: number;
  /** What the trial balance says customers owe (less their advances) more than the papers here. */
  customers: number;
  /** The same for what we owe suppliers. */
  suppliers: number;
}

/**
 * The opening entry. Receivables, payables and advances are posted from the papers here, by name, so statements and
 * ageing are right from the first day and always agree with the ledger; every other line comes from the trial balance.
 * Whatever does not agree (the papers against the trial balance, or its own two sides) goes to Opening balance equity,
 * where it stays in sight until somebody finds it.
 *
 * Many systems keep advances inside receivables and payables, so a side is compared with its advances taken off.
 */
export function buildOpening(p: {
  rows: readonly { accountId: number; debit: number; credit: number; name: string }[];
  accounts: OpeningAccounts;
  customers: readonly PartyBalance[];
  suppliers: readonly PartyBalance[];
  customerAdvances: readonly PartyBalance[];
  supplierAdvances: readonly PartyBalance[];
}): OpeningPlan {
  const A = p.accounts;
  const lines: PostLine[] = [];
  const side = (minor: number) => (minor > 0 ? { debit: fromMilli(minor) } : { credit: fromMilli(-minor) });
  const byAccount = new Map<number, { minor: number; names: string[] }>();
  for (const r of p.rows) {
    const cur = byAccount.get(r.accountId) ?? { minor: 0, names: [] };
    cur.minor += toMilli(r.debit) - toMilli(r.credit);
    cur.names.push(r.name);
    byAccount.set(r.accountId, cur);
  }
  const trial = sumMinor([...byAccount.values()].map((x) => x.minor));

  /** One side: its papers by name, and what the trial balance had on its two accounts (debits above zero). */
  const party = (type: "customer" | "supplier", parts: [account: number, sign: 1 | -1, words: string, list: readonly PartyBalance[]][]) => {
    let papers = 0;
    let old = 0;
    for (const [account, sign, words, list] of parts) {
      old += byAccount.get(account)?.minor ?? 0;
      byAccount.delete(account);
      for (const c of list) {
        const m = toMilli(c.amount) * sign;
        if (m === 0) continue;
        papers += m;
        lines.push({ account, ...side(m), partyType: type, partyId: c.id, description: `${words}: ${c.name}` });
      }
    }
    return old - papers;
  };
  const customers = party("customer", [
    [A.ar, 1, "Opening balance", p.customers],
    [A.customerAdvances, -1, "Advance at the start", p.customerAdvances],
  ]);
  const suppliers = party("supplier", [
    [A.ap, -1, "Opening balance", p.suppliers],
    [A.supplierAdvances, 1, "Advance at the start", p.supplierAdvances],
  ]);

  for (const [account, { minor, names }] of byAccount)
    if (minor !== 0) lines.push({ account, ...side(minor), description: `Opening balance (old system: ${names.join(", ").slice(0, 200)})` });
  if (customers) lines.push({ account: A.equity, ...side(customers), description: "What customers owe: the old trial balance against the open invoices here" });
  if (suppliers) lines.push({ account: A.equity, ...side(suppliers), description: "What we owe suppliers: the old trial balance against the open bills here" });
  if (trial) lines.push({ account: A.equity, ...side(-trial), description: "The old trial balance did not balance" });
  return { lines, trial: fromMilli(trial), customers: fromMilli(customers), suppliers: suppliers ? fromMilli(-suppliers) : 0 };
}
