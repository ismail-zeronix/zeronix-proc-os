import { toAmount, isDay } from "@/lib/validation";

/** A payment or an expense started from a line of a bank statement: what the bank says about it, and the way back. */
export interface FromBank {
  on: string;
  amount: number;
  account: number;
  reference: string;
  back: string;
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export const fromBankQuery = (f: FromBank) => new URLSearchParams({ on: f.on, amount: String(f.amount), account: String(f.account), ref: f.reference, back: f.back }).toString();

export function readFromBank(sp: Params): FromBank | null {
  const [on, back, amount, account] = [one(sp.on), one(sp.back), Number(one(sp.amount)), Number(one(sp.account))];
  // only ever back to a statement of ours
  if (!isDay(on) || !/^\/bank\/\d+\/statements\/\d+$/.test(back) || !(amount > 0) || !Number.isInteger(account)) return null;
  return { on, amount: toAmount(amount), account, reference: one(sp.ref).slice(0, 120), back };
}
