import type { ImportKind } from "./kinds";

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** What an import did (or would do), one short sentence a line. Pure. */
export function resultWords(kind: ImportKind, r: Record<string, number>, money: (n: number) => string): string[] {
  const n = (k: string) => r[k] ?? 0;
  const out: string[] = [];
  const say = (k: string, text: string) => {
    if (n(k)) out.push(text);
  };
  if (kind === "customers" || kind === "suppliers") {
    const one = kind === "customers" ? "customer" : "supplier";
    say("added", `${count(n("added"), one)} added`);
    say("also", `${count(n("also"), "contact")} you had already ${n("also") === 1 ? "is" : "are"} now a ${one} too`);
  }
  if (kind === "items") {
    say("added", `${count(n("added"), "item")} added`);
    say("changed", `${count(n("changed"), "item")} changed`);
    say("categories", `${count(n("categories"), "category", "categories")} added`);
  }
  if (kind === "stock") out.push(`${count(n("items"), "item")} counted, ${n("units").toLocaleString("en-US")} in all, worth ${money(n("value"))}`);
  if (kind === "receivables" || kind === "payables") {
    say("papers", `${count(n("papers"), kind === "receivables" ? "unpaid invoice" : "unpaid bill")}, ${money(n("owed"))}`);
    say("advances", `${count(n("advances"), "advance")}, ${money(n("advanced"))}`);
    say("contacts", `${count(n("contacts"), kind === "receivables" ? "new customer" : "new supplier")} added`);
  }
  if (kind === "trial_balance") out.push(`${count(n("accounts"), "account")} with a balance`);
  say("kept", `${count(n("kept"), "row")} left as ${n("kept") === 1 ? "it is" : "they are"}`);
  say("skipped", `${count(n("skipped"), "row")} skipped`);
  return out;
}
