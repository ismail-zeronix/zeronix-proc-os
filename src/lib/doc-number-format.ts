/** How a company writes a document number: prefix, the year or not, how many digits. Pure, so Settings previews what the server will do. */
export interface NumberFormat {
  prefix: string;
  year: "none" | "yyyy" | "yy";
  digits: number;
  /** Starts at 1 again each financial year; only with the year in the number. */
  yearly: boolean;
}

/** QT + 2027 + 43 → QT-2027-0043. A prefix that ends in a sign of its own uses that sign: INV/ → INV/2027/0043. */
export function formatNumber(f: NumberFormat, fiscalYear: number, n: number): string {
  return `${stemOf(f, fiscalYear)}${String(n).padStart(f.digits, "0")}`;
}

/** Everything before the running number. */
export function stemOf(f: NumberFormat, fiscalYear: number): string {
  const own = /[^\p{L}\p{N}]$/u.test(f.prefix);
  const sep = own ? f.prefix.slice(-1) : "-";
  const year = f.year === "yyyy" ? String(fiscalYear) : f.year === "yy" ? String(fiscalYear % 100).padStart(2, "0") : "";
  return `${f.prefix}${f.prefix && !own ? sep : ""}${year}${year ? sep : ""}`;
}

/** The running number inside a number written this way, or null when it is written otherwise. */
export function seqOf(f: NumberFormat, fiscalYear: number, number: string): number | null {
  const stem = stemOf(f, fiscalYear);
  const rest = number.startsWith(stem) ? number.slice(stem.length) : "";
  return /^\d{1,9}$/.test(rest) ? Number(rest) : null;
}

/** What is wrong with a format, in words; null when it is fine. */
export function formatProblem(f: NumberFormat): string | null {
  if (f.prefix.length > 12) return "Keep the prefix to 12 characters.";
  if (f.prefix && !/^[A-Za-z0-9][A-Za-z0-9/.\-_]*$/.test(f.prefix)) return "Use letters, digits, - / . and _ in the prefix, starting with a letter or a digit.";
  if (!Number.isInteger(f.digits) || f.digits < 1 || f.digits > 10) return "Use 1 to 10 digits.";
  if (f.yearly && f.year === "none") return "To start again every year, the year must be in the number. Otherwise next year's numbers would repeat.";
  return null;
}
