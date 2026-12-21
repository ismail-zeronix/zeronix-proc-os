/**
 * The words that tell one product from another are the ones with a number in them: the model (14250), the memory
 * (16gb), the warranty (1yr). Two names of the same product share those words; two different products differ in at
 * least one of the same kind (16gb against 32gb). Nothing is stored for this: it is worked out from the names.
 */

/** Unit words written apart from their number ("1 year", "15.6 inch") are joined to it, in one spelling. */
const UNIT: Record<string, string> = {
  yr: "yr", yrs: "yr", year: "yr", years: "yr", y: "yr",
  mo: "mo", month: "mo", months: "mo",
  gb: "gb", tb: "tb", mb: "mb", kb: "kb",
  in: "in", inch: "in", inches: "in", '"': "in",
  hz: "hz", ghz: "ghz", mhz: "mhz", w: "w", kw: "kw", v: "v", mah: "mah",
  mm: "mm", cm: "cm", m: "m", kg: "kg", g: "g", l: "l", ml: "ml", ltr: "l",
  pc: "pcs", pcs: "pcs", pack: "pack", port: "port", ports: "port",
};

/** Splits the text into lower-case words and keeps those with a digit, with unit words joined in one spelling. */
export function numberWords(text: string): string[] {
  const raw = text.toLowerCase().replace(/(\d)"/g, "$1 in").split(/[^a-z0-9.]+/).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let w = raw[i];
    if (!/\d/.test(w)) continue;
    // "1 year" → "1yr", "16 gb" → "16gb"
    if (/^\d+(\.\d+)?$/.test(w) && raw[i + 1] && UNIT[raw[i + 1]]) w += UNIT[raw[++i]];
    else {
      const m = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(w);
      if (m && UNIT[m[2]]) w = m[1] + UNIT[m[2]];
    }
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** The shape of a number word, its digits left out: "16gb" and "32gb" are both "#gb", so they can only be one or the other. */
const shape = (w: string) => w.replace(/\d+(\.\d+)?/g, "#");

/**
 * How two names compare on their number words: how many of the first one's the second also has (the same number with
 * another unit word, "512ssd" and "512gb", counts too), and whether they disagree: each has a word of the same shape that
 * the other has not (16gb and 512gb against 32gb and 512gb). Pure numbers (a model number) disagree only through the
 * model search itself.
 */
export function compareWords(a: readonly string[], b: readonly string[]): { shared: number; conflict: boolean } {
  const lead = (w: string) => /^\d+(\.\d+)?/.exec(w)?.[0] ?? null;
  let shared = 0;
  for (const w of a) if (b.includes(w) || (lead(w) && w !== lead(w) && b.some((x) => x !== lead(x) && lead(x) === lead(w)))) shared++;
  const extra = (x: readonly string[], y: readonly string[]) => new Set(x.filter((w) => !y.includes(w) && shape(w) !== "#").map(shape));
  const mine = extra(a, b);
  const theirs = extra(b, a);
  const conflict = [...mine].some((sh) => theirs.has(sh));
  return { shared, conflict };
}

/** The word to look the twins up by: the longest number word, a pure model number first. */
export function anchorWord(words: readonly string[]): string | null {
  const pick = (ws: readonly string[]) => [...ws].sort((x, y) => y.length - x.length)[0] ?? null;
  return pick(words.filter((w) => /^\d{3,}$/.test(w))) ?? pick(words.filter((w) => w.replace(/\D/g, "").length >= 2)) ?? null;
}

/** Enough number words agree for it to be the same product: at least two, and at least half of the shorter name's. */
export function looksSame(a: readonly string[], b: readonly string[]): boolean {
  const { shared, conflict } = compareWords(a, b);
  if (conflict) return false;
  return shared >= 2 && shared * 2 >= Math.min(a.length, b.length);
}
