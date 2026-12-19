/**
 * Reading a bank statement out of the file the bank gives (Excel or CSV): which column is which, money in and out with
 * the right sign, the oldest line first, and the balance before and after. Pure. On a statement a credit is money in and
 * a debit is money out, seen from the bank: the other way round than in our own books.
 */
import type { ImportField } from "@/lib/import-center/kinds";
import { cellText, dateOrder, readAmount, readDate, type DateOrder } from "@/lib/import-center/read";
import { exact, fromMilli, toMilli } from "@/lib/money";

export const STATEMENT_FIELDS: readonly ImportField[] = [
  { key: "date", label: "Date", required: true, type: "date", is: ["transactiondate", "date", "postingdate", "bookingdate", "entrydate", "txndate", "trandate", "valuedate", "transdate", "التاريخ", "تاريخالعملية", "تاريخالمعاملة", "تاريخالقيد"] },
  { key: "description", label: "Description", is: ["description", "narration", "narrative", "transactiondescription", "transactiondetails", "details", "particulars", "transaction", "remarks", "memo", "البيان", "الوصف", "التفاصيل", "وصفالعملية"] },
  { key: "reference", label: "Reference", is: ["reference", "referenceno", "referencenumber", "refno", "ref", "bankreference", "customerreference", "transactionreference", "transactionid", "chequeno", "chequenumber", "chqno", "chqrefno", "checknumber", "المرجع", "رقمالمرجع"] },
  { key: "out", label: "Money out", hint: "Debit or withdrawal", type: "amount", is: ["moneyout", "debit", "debitamount", "withdrawal", "withdrawals", "withdrawalamount", "withdrawalamt", "paidout", "dr", "debits", "payments", "مدين", "السحب", "سحب", "المسحوبات"] },
  { key: "in", label: "Money in", hint: "Credit or deposit", type: "amount", is: ["moneyin", "credit", "creditamount", "deposit", "deposits", "depositamount", "depositamt", "paidin", "cr", "credits", "receipts", "دائن", "الايداع", "ايداع", "الايداعات"] },
  { key: "amount", label: "Amount", hint: "One column for both: minus is out", type: "amount", is: ["amount", "transactionamount", "amountaed", "amountomr", "amountinaccountcurrency", "المبلغ", "مبلغالعملية"] }, // country-ok
  { key: "side", label: "Debit or credit", is: ["drcr", "crdr", "debitcredit", "creditdebit", "type", "transactiontype", "indicator", "sign", "مديندائن"] },
  { key: "balance", label: "Balance after", type: "amount", is: ["balance", "runningbalance", "closingbalance", "balanceafter", "accountbalance", "availablebalance", "ledgerbalance", "الرصيد"] },
];
export type StatementColumns = Partial<Record<"date" | "description" | "reference" | "out" | "in" | "amount" | "side" | "balance", number>>;

export interface StatementLine {
  date: string;
  description: string;
  reference: string;
  /** Plus is money in, minus is money out. */
  amount: number;
}

export interface ReadStatement {
  /** Oldest first. */
  lines: StatementLine[];
  /** The balance before the first line and after the last one, when the file shows balances. */
  opening: number | null;
  closing: number | null;
  /** What could not be read, by the row of the file. */
  problems: { no: number; text: string }[];
}

/** "1,250.00 Cr" is plus and "1,250.00 Dr" is minus on a statement; without the letters, the sign it has. */
function signed(v: string): number | null {
  const side = v.match(/(cr|dr)\.?\s*$/i)?.[1].toLowerCase();
  const n = readAmount(v.replace(/\s*(?:cr|dr)\.?\s*$/i, ""));
  return n == null || !side ? n : side === "cr" ? Math.abs(n) : -Math.abs(n);
}

const isOut = (v: string) => /^(d|dr|debit|withdrawal|out|-|مدين|سحب)\.?$/i.test(v.trim());
const isIn = (v: string) => /^(c|cr|credit|deposit|in|\+|دائن|ايداع|إيداع)\.?$/i.test(v.trim());
const isBroughtForward = (v: string) => /^(balance\s*(b\/?f|brought|forward)|opening\s*balance|b\/f\b|(ال)?رصيد\s*(ال)?(افتتاحي|سابق|مرحل))/i.test(v);
const isCarried = (v: string) => /^(closing\s*balance|balance\s*(c\/?f|carried)|(grand\s*)?totals?\s*:?$|الرصيد الختامي|المجموع|الاجمالي|الإجمالي)/i.test(v);

/** Which columns are needed before the rows can be read. */
export function columnsMissing(c: StatementColumns): string | null {
  if (c.date == null) return "Say which column has the date.";
  if (c.amount == null && c.in == null && c.out == null) return "Say which column has the money in, and which the money out.";
  return null;
}

export function readStatement(rows: readonly { no: number; cells: readonly string[] }[], c: StatementColumns, order?: DateOrder): ReadStatement {
  const at = (r: { cells: readonly string[] }, i: number | undefined) => (i == null ? "" : cellText(r.cells[i]));
  const days = order ?? dateOrder(rows.map((r) => at(r, c.date)));
  const problems: ReadStatement["problems"] = [];
  const found: (StatementLine & { no: number; balance: number | null })[] = [];
  let forward: number | null = null;
  for (const r of rows) {
    const words = at(r, c.description);
    const said = r.cells.map(cellText).filter(Boolean);
    const balance = c.balance == null || !at(r, c.balance) ? null : signed(at(r, c.balance));
    const money = [c.in, c.out, c.amount].map((i) => at(r, i)).filter((v) => v && !/^[-–—]$/.test(v));
    const date = readDate(at(r, c.date), days);
    if (!said.length || said.some(isCarried)) continue;
    if (said.some(isBroughtForward)) {
      forward ??= balance ?? (money.length ? signed(money[0]) : null);
      continue;
    }
    if (!date) {
      // the rest of a long description on a line of its own
      if (date === "" && !money.length && balance == null && found.length) {
        found.at(-1)!.description = `${found.at(-1)!.description} ${said.join(" ")}`.trim();
        continue;
      }
      if (money.length) problems.push({ no: r.no, text: at(r, c.date) ? `"${at(r, c.date)}" is not a date` : "No date" });
      continue;
    }
    let amount: number | null;
    if (c.in != null || c.out != null) {
      const [i, o] = [signed(at(r, c.in)), signed(at(r, c.out))];
      amount = i == null || o == null ? null : fromMilli(toMilli(Math.abs(i)) - toMilli(Math.abs(o)));
      if (c.amount != null && !amount && !at(r, c.in) && !at(r, c.out)) amount = signed(at(r, c.amount));
    } else {
      amount = signed(at(r, c.amount));
      const side = at(r, c.side);
      if (amount != null && isOut(side)) amount = -Math.abs(amount);
      else if (amount != null && isIn(side)) amount = Math.abs(amount);
    }
    if (amount == null) problems.push({ no: r.no, text: `"${money.join(" / ")}" is not an amount` });
    else if (amount) found.push({ no: r.no, date, description: words, reference: at(r, c.reference), amount: exact(amount), balance });
  }

  // oldest first: the balances say which way the list runs, and where there are none the dates do
  const steps = (list: typeof found) => list.slice(1).filter((x, i) => x.balance != null && list[i].balance != null && toMilli(x.balance) === toMilli(list[i].balance!) + toMilli(x.amount)).length;
  const back = [...found].reverse();
  const [down, up] = [steps(found), steps(back)];
  const newestFirst = down === up ? found.length > 1 && found[0].date > found.at(-1)!.date : up > down;
  const list = newestFirst ? back : found;
  // some banks give the order of the day but not of the days
  if (down === 0 && up === 0) list.sort((a, b) => a.date.localeCompare(b.date));

  const [first, last] = [list[0], list.at(-1)];
  const opening = first?.balance != null ? fromMilli(toMilli(first.balance) - toMilli(first.amount)) : forward;
  const sum = list.reduce((s, x) => s + toMilli(x.amount), 0);
  const closing = last?.balance ?? (opening == null ? null : fromMilli(toMilli(opening) + sum));
  return { lines: list.map((x) => ({ date: x.date, description: x.description.slice(0, 500), reference: x.reference.slice(0, 120), amount: x.amount })), opening, closing, problems };
}

/** The lines without those an earlier statement already had (two files that overlap): the same day, words and amount. */
export function leaveOutKnown(lines: readonly StatementLine[], known: readonly StatementLine[]): { fresh: StatementLine[]; known: StatementLine[] } {
  const key = (l: StatementLine) => `${l.date}|${toMilli(l.amount)}|${`${l.description}${l.reference}`.toLowerCase().replace(/\s+/g, "")}`;
  const have = new Map<string, number>();
  for (const l of known) have.set(key(l), (have.get(key(l)) ?? 0) + 1);
  const out = { fresh: [] as StatementLine[], known: [] as StatementLine[] };
  for (const l of lines) {
    const n = have.get(key(l)) ?? 0;
    if (n > 0) have.set(key(l), n - 1);
    (n > 0 ? out.known : out.fresh).push(l);
  }
  return out;
}

/* ---------- matching ---------- */

export interface BankLine {
  id: number;
  date: string;
  amount: number;
  text: string;
}
export interface BookLine {
  id: number;
  date: string;
  amount: number;
  /** Everything the books know about it: names, numbers, the reference, the memo. */
  text: string;
}
export interface Suggestion {
  bookId: number;
  /** Nothing else fits as well, so it may be accepted with the others in one go. */
  sure: boolean;
  why: "reference" | "name" | "amount";
}

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
/** Numbers people copy between the bank and the books: cheque, transfer and invoice numbers, without leading zeros. */
const numbersIn = (s: string) => new Set((s.match(/[a-z]*[-/]?\d[\d-/]{2,}/gi) ?? []).map((x) => x.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^[a-z]*0*/, "")).filter((x) => x.length >= 3));
const COMMON = new Set(["payment", "received", "transfer", "from", "invoice", "bank", "trading", "company", "general", "services", "expense", "paid", "cheque", "deposit", "deposited", "llc", "spc", "fzco", "customer", "supplier", "current", "account"]);
const wordsIn = (s: string) => new Set(s.toLowerCase().split(/[^a-zء-ي]+/).filter((w) => w.length >= 4 && !COMMON.has(w)));
const shares = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

/** The books write it up to this many days before the bank shows it, or after. */
export const BEFORE = 14;
export const AFTER = 7;

/**
 * For each line of the bank, the entry in our books that is most likely the same money: the same amount the same way,
 * near in time, better when a number or a name is in both. An entry is suggested once.
 */
export function suggest(bank: readonly BankLine[], books: readonly BookLine[]): Map<number, Suggestion> {
  const byAmount = new Map<number, (BookLine & { nos: Set<string>; words: Set<string> })[]>();
  for (const b of books) {
    const k = toMilli(b.amount);
    byAmount.set(k, [...(byAmount.get(k) ?? []), { ...b, nos: numbersIn(b.text), words: wordsIn(b.text) }]);
  }
  const pairs: { bank: number; book: number; score: number; why: Suggestion["why"] }[] = [];
  for (const l of bank) {
    const [nos, words] = [numbersIn(l.text), wordsIn(l.text)];
    for (const b of byAmount.get(toMilli(l.amount)) ?? []) {
      const gap = daysBetween(l.date, b.date);
      if (gap > BEFORE || gap < -AFTER) continue;
      const why = shares(nos, b.nos) ? "reference" : shares(words, b.words) ? "name" : "amount";
      pairs.push({ bank: l.id, book: b.id, why, score: { reference: 100, name: 50, amount: 0 }[why] - Math.abs(gap) });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.bank - b.bank || a.book - b.book);
  const out = new Map<number, Suggestion>();
  const used = new Set<number>();
  for (const p of pairs) {
    if (out.has(p.bank) || used.has(p.book)) continue;
    // another pair that fits nearly as well makes it a guess
    const rival = pairs.some((q) => q !== p && (q.bank === p.bank || q.book === p.book) && p.score - q.score < 10);
    used.add(p.book);
    out.set(p.bank, { bookId: p.book, sure: !rival, why: p.why });
  }
  return out;
}

/** The sums of a reconciliation, worked out in one place for the page, the Finish button and the tests. */
export function standing(x: { books: number; outstanding: number; ahead: number; closing: number }) {
  const atBank = fromMilli(toMilli(x.books) - toMilli(x.outstanding) + toMilli(x.ahead));
  return { atBank, difference: fromMilli(toMilli(x.closing) - toMilli(atBank)) };
}
