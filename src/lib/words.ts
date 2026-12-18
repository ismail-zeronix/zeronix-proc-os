/**
 * Amounts in words for invoices and receipts, in the company's currency: "UAE Dirhams Two Thousand Six Hundred Twenty-Five
 * and Fifty Fils Only", "Omani Rials Twelve and Five Hundred Baisa Only".
 */
import type { CurrencyFormat } from "@/lib/currency";

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", "Thousand", "Million", "Billion"];

function underThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
  else if (n > 0) parts.push(ONES[n]);
  return parts.join(" ");
}

export function wholeInWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const groups: string[] = [];
  for (let i = 0; n > 0 && i < SCALES.length; i++, n = Math.floor(n / 1000)) {
    const g = n % 1000;
    if (g) groups.unshift(`${underThousand(g)}${SCALES[i] ? ` ${SCALES[i]}` : ""}`);
  }
  return groups.join(" ");
}

/** What the whole units and the small units of a currency are called on paper. */
const NAMES: Record<string, [string, string]> = {
  AED: ["UAE Dirhams", "Fils"],
  OMR: ["Omani Rials", "Baisa"],
  SAR: ["Saudi Riyals", "Halalas"],
  BHD: ["Bahraini Dinars", "Fils"],
  KWD: ["Kuwaiti Dinars", "Fils"],
  QAR: ["Qatari Riyals", "Dirhams"],
  USD: ["US Dollars", "Cents"],
};

export function amountInWords(amount: number, c: CurrencyFormat): string {
  const per = c.decimals === 3 ? 1000 : 100;
  const minor = Math.round(Math.abs(amount) * per);
  const whole = Math.floor(minor / per);
  const rest = minor % per;
  const [major, small] = NAMES[c.code] ?? [c.code, "Cents"];
  return `${major} ${wholeInWords(whole)}${rest ? ` and ${wholeInWords(rest)} ${small}` : ""} Only`;
}
