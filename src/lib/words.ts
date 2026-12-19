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

// ---- Arabic ----

/** How a thing is counted in Arabic: one of it, two of it, 3 to 10, 11 to 99, and after a round hundred or thousand. */
interface Counted {
  one: string;
  two: string;
  few: string;
  many: string;
  round: string;
  /** Baisa is feminine: its numbers take the other form. */
  feminine?: boolean;
}
const NAMES_AR: Record<string, [Counted, Counted]> = {
  AED: [
    { one: "درهم إماراتي واحد", two: "درهمان إماراتيان", few: "دراهم إماراتية", many: "درهماً إماراتياً", round: "درهم إماراتي" },
    { one: "فلس واحد", two: "فلسان", few: "فلوس", many: "فلساً", round: "فلس" },
  ],
  OMR: [
    { one: "ريال عماني واحد", two: "ريالان عمانيان", few: "ريالات عمانية", many: "ريالاً عمانياً", round: "ريال عماني" },
    { one: "بيسة واحدة", two: "بيستان", few: "بيسات", many: "بيسة", round: "بيسة", feminine: true },
  ],
};

const ONES_AR = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة"];
const ONES_AR_F = ["", "واحدة", "اثنتان", "ثلاث", "أربع", "خمس", "ست", "سبع", "ثماني", "تسع", "عشر"];
const TENS_AR = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUNDREDS_AR = ["", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];
const SCALES_AR: (Counted | null)[] = [
  null,
  { one: "ألف", two: "ألفان", few: "آلاف", many: "ألفاً", round: "ألف" },
  { one: "مليون", two: "مليونان", few: "ملايين", many: "مليوناً", round: "مليون" },
  { one: "مليار", two: "ملياران", few: "مليارات", many: "ملياراً", round: "مليار" },
];

function underHundredAr(n: number, f: boolean): string {
  const ones = f ? ONES_AR_F : ONES_AR;
  if (n <= 10) return ones[n];
  if (n === 11) return f ? "إحدى عشرة" : "أحد عشر";
  if (n === 12) return f ? "اثنتا عشرة" : "اثنا عشر";
  if (n < 20) return `${ones[n - 10]} ${f ? "عشرة" : "عشر"}`;
  const one = n % 10;
  const tens = TENS_AR[Math.floor(n / 10)];
  if (!one) return tens;
  return `${f && one === 1 ? "إحدى" : f && one === 8 ? "ثمانٍ" : ones[one]} و${tens}`;
}

/** `bare`: the counted thing stands right after a round two hundred, which then loses its last letter (مائتا درهم). */
function underThousandAr(n: number, f: boolean, bare = false): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const hundreds = h === 2 && !rest && bare ? "مائتا" : HUNDREDS_AR[h];
  return [hundreds, underHundredAr(rest, f)].filter(Boolean).join(" و");
}

/** The form the counted thing takes after a number. */
const after = (n: number, c: Counted) => {
  const last = n % 100;
  return last >= 3 && last <= 10 ? c.few : last >= 11 ? c.many : c.round;
};

/** A whole number and what it counts: "ألف ومائة وأربعة وأربعون درهماً إماراتياً". */
function countedAr(n: number, c: Counted): string {
  if (n === 0) return `صفر ${c.round}`;
  if (n === 1) return c.one;
  if (n === 2) return c.two;
  const parts: string[] = [];
  let left = n;
  const groups: number[] = [];
  for (; left > 0; left = Math.floor(left / 1000)) groups.push(left % 1000);
  const last = groups.findIndex((g) => g > 0);
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    const scale = SCALES_AR[i];
    // the last group stands right before the counted thing
    const bare = i === last;
    if (!scale) parts.push(underThousandAr(g, !!c.feminine, bare));
    else if (g === 1) parts.push(scale.one);
    else if (g === 2) parts.push(bare ? scale.two.slice(0, -1) : scale.two);
    else {
      const form = after(g, scale);
      parts.push(`${underThousandAr(g, false, true)} ${bare && form === scale.many ? scale.round : form}`);
    }
  }
  return `${parts.join(" و")} ${after(n, c)}`;
}

/** "فقط ألف ومائة وأربعة وأربعون درهماً إماراتياً وخمسون فلساً لا غير". A currency without Arabic names keeps its code. */
export function amountInWordsAr(amount: number, c: CurrencyFormat): string {
  const per = c.decimals === 3 ? 1000 : 100;
  const minor = Math.round(Math.abs(amount) * per);
  const whole = Math.floor(minor / per);
  const rest = minor % per;
  const names = NAMES_AR[c.code];
  if (!names) return `فقط ${(minor / per).toFixed(c.decimals)} ${c.code} لا غير`;
  const said = [whole || !rest ? countedAr(whole, names[0]) : "", rest ? countedAr(rest, names[1]) : ""].filter(Boolean).join(" و");
  return `فقط ${said} لا غير`;
}
