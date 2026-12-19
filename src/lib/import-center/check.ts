/**
 * Checks the rows of an imported file against what the company has, before anything is saved. Pure: the server gives it
 * what is here already (load.ts); the same check runs again inside the import itself (run.ts), so what the screen said is
 * what happens. A problem stops the import until the cell is put right or the row is skipped; a note only tells.
 */
import type { Book } from "@/lib/book";
import { countryChoices, isCountryCode, termsOf } from "@/lib/contacts/country";
import { contactSchema, customerSchema, supplierSchema, type ContactFields, type CustomerFields, type SupplierFields } from "@/lib/contacts/fields";
import { cleanTaxNumber, normName, phoneTail } from "@/lib/contacts/match";
import { cleanSerials } from "@/lib/inventory/costing";
import { daysBetween, dueDateFor } from "@/lib/invoicing";
import { partNorm, type ItemKind } from "@/lib/items";
import { suggestAccount, type AccountLite } from "@/lib/ledger/opening";
import { exact, fitsCurrency, fromMilli, roundMoney, roundQty, toMilli } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import { regimeFor } from "@/lib/tax/regime";
import type { ImportField, ImportKind } from "./kinds";
import { nearest, readAmount, readDate, readDays, readYes, type DateOrder } from "./read";

export interface RowIn {
  id: number;
  /** Its number in the file. */
  no: number;
  values: Record<string, string>;
  skipped: boolean;
}

export interface Problem {
  field: string;
  text: string;
  /** A value that puts it right, offered as a button. */
  use?: string;
}

/** What importing the row does: adds a record, uses the one that is here, changes it, or nothing at all. */
export type Does = "add" | "keep" | "change" | "none";

export interface CheckedRow<T> {
  id: number;
  no: number;
  values: Record<string, string>;
  state: "bad" | "note" | "ok" | "skip";
  does: Does;
  problems: Problem[];
  notes: Problem[];
  /** The row ready to save; null when it has a problem or is skipped. */
  out: T | null;
}

export interface KnownContact {
  id: number;
  name: string;
  norm: string;
  taxNumber: string;
  phone: string;
  isCustomer: boolean;
  isSupplier: boolean;
  terms: number | null;
}
export interface KnownItem {
  id: number;
  sku: string;
  name: string;
  part: string;
  kind: ItemKind;
  trackStock: boolean;
  trackSerials: boolean;
  moved: boolean;
  /** Its barcode and those of its bigger units. */
  codes: string[];
}

/** What the company has and how it works, as far as the checks need it. */
export interface CheckContext {
  book: Book;
  /** The day the books start; the balances are of the evening before. */
  start: string | null;
  dates: DateOrder;
  /** Items that are here already: change them from the file, or leave them as they are. */
  update: boolean;
  contacts: KnownContact[];
  items: KnownItem[];
  categories: string[];
  people: { id: number; name: string; email: string }[];
  invoices: string[];
  /** "supplierId|their number" of every bill that stands. */
  bills: string[];
  accounts: AccountLite[];
  /** Account of the old system → ours, from the last time. */
  saved: Record<string, number>;
  fields: readonly ImportField[];
}

export interface ContactOut {
  contact: ContactFields;
  customer: CustomerFields | null;
  supplier: SupplierFields | null;
  person: { name: string; phone: string; email: string } | null;
  ownerId: number | null;
  /** The contact that is here already. */
  existing: number | null;
}
export interface ItemOut {
  existing: number | null;
  /** Only what the file says; a new item starts with the usual values for the rest. */
  sku: string;
  name: string;
  category?: string;
  kind?: ItemKind;
  unit?: string;
  salePrice?: number;
  purchasePrice?: number;
  taxCode?: string;
  trackStock?: boolean;
  trackSerials?: boolean;
  reorderLevel?: number;
  brand?: string;
  partNumber?: string;
  description?: string;
  barcode?: string;
  /** One bigger unit: added to the ones the item has, or in place of the one with that name. */
  bigger?: { name: string; per: number; salePrice: number | null; barcode: string };
}
export interface StockOut {
  itemId: number;
  qty: number;
  value: number;
  serials: string[];
  /** The item did not keep stock yet. */
  turnOn: boolean;
}
export interface OpenOut {
  /** The contact, or the name to add one with. */
  contactId: number | null;
  name: string;
  number: string;
  date: string;
  dueDate: string;
  termsDays: number;
  /** Above zero: an unpaid paper. Below: an advance. */
  amount: number;
  reference: string;
}
export interface TbOut {
  name: string;
  code: string;
  debit: number;
  credit: number;
  accountId: number;
}
export interface OutOf {
  customers: ContactOut;
  suppliers: ContactOut;
  items: ItemOut;
  stock: StockOut;
  receivables: OpenOut;
  payables: OpenOut;
  trial_balance: TbOut;
}

/** Collects what is said about one row. */
class Row {
  problems: Problem[] = [];
  notes: Problem[] = [];
  constructor(
    readonly r: RowIn,
    readonly ctx: CheckContext,
  ) {}
  v = (key: string): string => (this.r.values[key] ?? "").trim();
  bad = (field: string, text: string, use?: string) => void this.problems.push({ field, text, use });
  note = (field: string, text: string, use?: string) => void this.notes.push({ field, text, use });

  /** An amount of the company's currency; undefined when empty or wrong. */
  amount(key: string, label: string, o: { minus?: boolean; free?: boolean } = {}): number | undefined {
    if (!this.v(key)) return undefined;
    const n = readAmount(this.v(key));
    if (n === null) return void this.bad(key, `${label}: "${this.v(key)}" is not a number.`);
    if (n < 0 && !o.minus) return void this.bad(key, `${label} cannot be below zero.`);
    if (Math.abs(n) > 1e10) return void this.bad(key, `${label} is too large.`);
    if (!o.free && !fitsCurrency(n, this.ctx.book.decimals)) return void this.bad(key, `${label} has more than ${this.ctx.book.decimals} decimals.`, String(roundMoney(n, this.ctx.book.decimals)));
    return n;
  }
  text(key: string, label: string, max: number): string {
    const t = this.v(key);
    if (t.length > max) this.bad(key, `${label} is longer than ${max} characters.`, t.slice(0, max).trim());
    return t;
  }
  done<T>(does: Does, out: () => T): CheckedRow<T> {
    const { id, no, values, skipped } = this.r;
    const base = { id, no, values, problems: skipped ? [] : this.problems, notes: skipped ? [] : this.notes };
    if (skipped) return { ...base, state: "skip", does: "none", out: null };
    if (this.problems.length) return { ...base, state: "bad", does, out: null };
    return { ...base, state: this.notes.length ? "note" : "ok", does, out: does === "none" ? null : out() };
  }
}

/** Says when a value is on an earlier row too. */
const seenBefore = () => {
  const rows = new Map<string, number>();
  return (key: string, no: number): number | null => {
    const at = rows.get(key);
    if (at === undefined) rows.set(key, no);
    return at ?? null;
  };
};

const SHORT: Record<string, string> = { uae: "AE", ksa: "SA", uk: "GB", usa: "US", us: "US" };

function countryCode(v: string, names: Map<string, string>): string | null {
  if (!v) return "";
  const up = v.toUpperCase();
  if (isCountryCode(up)) return up;
  const key = v.toLowerCase().replace(/[.]/g, "").replace(/^the /, "").trim();
  return SHORT[key] ?? names.get(key) ?? null;
}

function checkContacts(side: "customer" | "supplier", rows: readonly RowIn[], ctx: CheckContext): CheckedRow<ContactOut>[] {
  const byNorm = new Map(ctx.contacts.map((c) => [c.norm, c]));
  const byTax = new Map(ctx.contacts.filter((c) => c.taxNumber).map((c) => [c.taxNumber, c]));
  const byPhone = new Map(ctx.contacts.filter((c) => phoneTail(c.phone)).map((c) => [phoneTail(c.phone), c]));
  const near = nearest(ctx.contacts, (c) => c.norm);
  const names = new Map(countryChoices(ctx.book.country).map((c) => [c.name.toLowerCase(), c.code]));
  const nameSeen = seenBefore();
  const taxSeen = seenBefore();
  return rows.map((r) => {
    const w = new Row(r, ctx);
    const name = w.v("name");
    const norm = normName(name) || name.toLowerCase();
    if (!name) w.bad("name", "Enter the name.");
    const country = countryCode(w.v("country"), names);
    if (country === null) w.bad("country", `"${w.v("country")}" is not a country we know. Write its name in English, or leave it empty.`);
    const code = country || ctx.book.country;
    const terms = termsOf(code);
    const taxNumber = cleanTaxNumber(w.v("taxNumber"));
    const wrong = taxNumber ? terms.taxIdProblem(taxNumber) : null;
    if (wrong) w.bad("taxNumber", wrong);
    const typed = w.v("region").toLowerCase().replace(/[^a-z]/g, "");
    const region = terms.regions?.find((x) => x.toLowerCase().replace(/[^a-z]/g, "") === typed) ?? w.v("region");
    const days = readDays(w.v("terms"));
    if (days === null) w.bad("terms", `Days to pay: "${w.v("terms")}" is not a number of days.`);
    const limit = side === "customer" ? w.amount("limit", "Credit limit") : undefined;

    let ownerId: number | null = null;
    const who = side === "customer" ? w.v("owner").toLowerCase() : "";
    if (who) {
      ownerId = ctx.people.find((p) => p.email.toLowerCase() === who || p.name.toLowerCase() === who)?.id ?? null;
      if (!ownerId) w.note("owner", `${w.v("owner")} is not in your team, so nobody looks after this customer yet.`);
    }

    const contact: ContactFields = {
      name,
      nameAr: w.v("nameAr"),
      taxNumber,
      registrationNo: w.v("registrationNo"),
      ...(country ? { country } : {}),
      street: w.v("street").replace(/\s*\n\s*/g, "\n"),
      area: w.v("area"),
      city: w.v("city"),
      region,
      postcode: w.v("postcode"),
      phone: w.v("phone"),
      email: w.v("email"),
      notes: w.v("notes"),
    };
    const part = side === "customer" ? { termsDays: days ?? null, ...(limit !== undefined ? { creditLimit: limit || null } : {}) } : { termsDays: days ?? null, bankName: w.v("bankName"), iban: w.v("iban").replace(/\s+/g, "").toUpperCase() };
    const rules = side === "customer" ? customerSchema : supplierSchema;
    for (const issue of [...(contactSchema.safeParse(contact).error?.issues ?? []), ...(rules.safeParse(part).error?.issues ?? [])]) {
      const field = String(issue.path[0] ?? "name");
      const key = { termsDays: "terms", creditLimit: "limit" }[field] ?? field;
      if (!w.problems.some((p) => p.field === key)) w.bad(key, issue.code === "too_big" ? `${ctx.fields.find((f) => f.key === key)?.label ?? "This"} is too long.` : issue.message);
    }
    const person = [w.v("person"), w.v("personPhone"), w.v("personEmail")].some(Boolean) ? { name: (w.v("person") || name).slice(0, 120), phone: w.v("personPhone").slice(0, 60), email: w.v("personEmail").slice(0, 200) } : null;

    const here = byNorm.get(norm) ?? (taxNumber ? byTax.get(taxNumber) : undefined);
    const twin = r.skipped || !name ? null : (nameSeen(norm, r.no) ?? (taxNumber && !wrong ? taxSeen(taxNumber, r.no) : null));
    if (twin) w.bad("name", `The same company as row ${twin}. Skip one of them, or change the name.`);
    else if (here) {
      const is = side === "customer" ? here.isCustomer : here.isSupplier;
      w.note("name", is ? `${here.name} is here already and stays as it is.` : `${here.name} is here already and becomes a ${side} too.`);
      return w.done(is ? "none" : "change", () => ({ contact, customer: side === "customer" ? part : null, supplier: side === "supplier" ? part : null, person: null, ownerId: null, existing: here.id }));
    } else if (name) {
      const same = phoneTail(contact.phone ?? "") ? byPhone.get(phoneTail(contact.phone ?? "")) : undefined;
      const close = same ?? near(norm);
      if (close) w.note("name", same ? `The same phone as ${close.name}, which is here already.` : `Looks like ${close.name}, which is here already.`, close.name);
    }
    return w.done("add", () => ({ contact, customer: side === "customer" ? part : null, supplier: side === "supplier" ? part : null, person, ownerId, existing: null }));
  });
}

/** The VAT code a word or a rate of another system means; null when it means none of ours. */
export function vatCode(v: string, book: Book): string | null {
  const regime = regimeFor(book.tax);
  const codes = regime.salesCodes;
  const up = v.trim().toUpperCase();
  if (codes.includes(up)) return up;
  const pick = (c: string) => (codes.includes(c) ? c : null);
  if (/exempt|معف/i.test(v)) return pick("EX");
  if (/out of scope|non.?tax|no (vat|tax)|not applicable|^n\/?a$/i.test(v)) return pick("OS");
  if (/export/i.test(v)) return pick("XP");
  if (/zero/i.test(v)) return pick("ZR");
  const rate = v.match(/(\d+(?:\.\d+)?)/);
  if (rate) {
    // "5%" from a list, 0.05 from a percentage cell in Excel
    const n = Number(rate[1]);
    const at = codes.find((c) => regime.code(c).ratePct === n) ?? (n > 0 && n < 1 ? codes.find((c) => Math.abs(regime.code(c).ratePct - n * 100) < 1e-9) : undefined);
    return at ?? null;
  }
  return /standard|^vat$/i.test(v) ? pick("SR") : null;
}

function checkItems(rows: readonly RowIn[], ctx: CheckContext): CheckedRow<ItemOut>[] {
  const bySku = new Map(ctx.items.map((i) => [i.sku.toLowerCase(), i]));
  const byName = new Map(ctx.items.map((i) => [i.name.toLowerCase(), i]));
  const known = new Set(ctx.categories.map((c) => c.toLowerCase()));
  const skuSeen = seenBefore();
  const nameSeen = seenBefore();
  const codeSeen = seenBefore();
  const byCode = new Map(ctx.items.flatMap((i) => i.codes.map((c) => [c, i] as const)));
  return rows.map((r) => {
    const w = new Row(r, ctx);
    const name = w.text("name", "The name", 200);
    const sku = w.text("sku", "The code", 40);
    if (!name) w.bad("name", "Enter the name.");
    const out: ItemOut = { existing: null, sku, name };
    const set = <K extends keyof ItemOut>(key: string, k: K, value: () => ItemOut[K]) => {
      if (w.v(key)) out[k] = value();
    };
    set("category", "category", () => w.text("category", "The category", 80));
    const type = w.v("kind").toLowerCase();
    const service = /serv|خدم|labou?r/.test(type);
    if (type) out.kind = service ? "service" : "goods";
    set("unit", "unit", () => w.text("unit", "The unit", 20));
    set("brand", "brand", () => w.text("brand", "The brand", 80));
    set("partNumber", "partNumber", () => w.text("partNumber", "The part number", 80));
    set("description", "description", () => w.text("description", "The description", 1000));
    const sale = w.amount("salePrice", "The selling price");
    if (sale !== undefined) out.salePrice = sale;
    const buy = w.amount("purchasePrice", "The buying price");
    if (buy !== undefined) out.purchasePrice = buy;
    if (w.v("vat")) {
      const code = vatCode(w.v("vat"), ctx.book);
      if (code) out.taxCode = code;
      else w.bad("vat", `VAT: "${w.v("vat")}" is not a rate of your country. Write ${regimeFor(ctx.book.tax).salesCodes.join(", ")}.`);
    }
    const yes = (key: string, label: string) => {
      const a = readYes(w.v(key));
      if (a === null) w.bad(key, `${label}: write yes or no.`);
      return a ?? undefined;
    };
    const serials = service ? false : yes("trackSerials", "Serial numbers");
    const stock = service ? false : (yes("trackStock", "Keep stock") ?? (serials || undefined));
    if (serials !== undefined) out.trackSerials = serials;
    if (stock !== undefined) out.trackStock = stock || !!serials;
    const reorder = w.amount("reorder", "Warn below", { free: true });
    if (reorder !== undefined) out.reorderLevel = roundQty(reorder);
    const barcode = (key: string) => {
      const c = w.text(key, "The barcode", 80).replace(/\s+/g, "");
      if (/^\d(\.\d+)?E\+?\d+$/i.test(c)) w.bad(key, "Excel has shortened this barcode. Make the column text in Excel and bring the file in again, or type it here.");
      return c;
    };
    const code = barcode("barcode");
    if (code) out.barcode = code;
    const big = w.text("bigUnit", "The bigger unit", 20);
    const per = w.amount("bigPer", "How many in it", { free: true });
    const bigPrice = w.amount("bigPrice", "Its selling price");
    const bigCode = barcode("bigBarcode");
    if (big && !(per !== undefined && per > 1)) w.bad("bigPer", `Say how many are in one ${big}: more than 1.`);
    else if (big && big.toLowerCase() === (out.unit ?? "").toLowerCase()) w.bad("bigUnit", `${big} is the item's own unit already.`);
    else if (big) out.bigger = { name: big, per: roundQty(per as number), salePrice: bigPrice ?? null, barcode: bigCode };
    else if (per !== undefined || bigCode) w.bad("bigUnit", "Name the bigger unit, such as carton.");

    if (r.skipped) return w.done("add", () => out);
    const twin = sku ? skuSeen(sku.toLowerCase(), r.no) : name ? nameSeen(name.toLowerCase(), r.no) : null;
    if (twin) w.bad(sku ? "sku" : "name", sku ? `Code ${sku} is on row ${twin} too.` : `${name} is on row ${twin} too. Give each its own code, or skip one.`);
    const here = sku ? bySku.get(sku.toLowerCase()) : byName.get(name.toLowerCase());
    for (const [key, c] of [["barcode", code], ["bigBarcode", bigCode]] as const) {
      if (!c) continue;
      const at = codeSeen(c, r.no);
      const on = byCode.get(c);
      if (at) w.bad(key, at === r.no ? `Barcode ${c} is twice on this row.` : `Barcode ${c} is on row ${at} too.`);
      else if (on && on !== here) w.bad(key, `Barcode ${c} is already on ${on.name} (${on.sku}).`);
    }
    if (here) {
      const switched = (out.kind && out.kind !== here.kind) || (out.trackStock !== undefined && out.trackStock !== here.trackStock) || (out.trackSerials !== undefined && out.trackSerials !== here.trackSerials);
      if (!ctx.update) w.note("name", `${here.name} (${here.sku}) is here already and stays as it is.`);
      else if (here.moved && switched) w.bad("name", `${here.sku} has stock moves, so goods or service, keeping stock and serial numbers can no longer change.`);
      else w.note("name", here.name === name ? `${here.sku} is changed.` : `${here.sku} is changed. It was called ${here.name}.`);
      return w.done(ctx.update ? "change" : "none", () => ({ ...out, existing: here.id }));
    }
    if (out.category && !known.has(out.category.toLowerCase())) w.note("category", `New category: ${out.category}.`);
    return w.done("add", () => out);
  });
}

/** An item as a file names it: by its code, its name, or its part number. */
function itemFinder(items: readonly KnownItem[]) {
  const bySku = new Map(items.map((i) => [i.sku.toLowerCase(), i]));
  const byName = new Map(items.map((i) => [i.name.toLowerCase(), i]));
  const byPart = new Map(items.filter((i) => i.part).map((i) => [i.part, i]));
  const near = nearest(items, (i) => i.name.toLowerCase());
  return {
    find: (v: string) => (v ? (bySku.get(v.toLowerCase()) ?? byName.get(v.toLowerCase()) ?? (partNorm(v) ? byPart.get(partNorm(v)) : undefined)) : undefined),
    near: (v: string) => near(v.toLowerCase()),
  };
}

function checkStock(rows: readonly RowIn[], ctx: CheckContext): CheckedRow<StockOut>[] {
  const items = itemFinder(ctx.items);
  const seen = seenBefore();
  return rows.map((r) => {
    const w = new Row(r, ctx);
    const typed = w.v("item") || w.v("itemName");
    const item = items.find(w.v("item")) ?? items.find(w.v("itemName"));
    if (!typed) w.bad("item", "Enter the code or the name of the item.");
    else if (!item) {
      const close = items.near(w.v("itemName") || typed);
      w.bad("item", close ? `There is no item ${typed}. Did you mean ${close.name} (${close.sku})?` : `There is no item ${typed}. Bring in your items first, or skip this row.`, close?.sku);
    } else if (item.kind === "service") w.bad("item", `${item.name} is a service, so it has no stock.`);
    const qty = w.amount("qty", "The quantity", { minus: true, free: true });
    if (!w.v("qty")) w.bad("qty", "Enter how many there are.");
    if (qty !== undefined && qty < 0) w.bad("qty", "You cannot start with less than nothing. Count what is on the shelf.");
    if (qty !== undefined && roundQty(qty) !== qty) w.bad("qty", "A quantity has at most 3 decimals.", String(roundQty(qty)));
    if (qty === 0 && !w.problems.length) {
      w.note("qty", "None on the shelf: nothing to bring in.");
      return w.done<StockOut>("none", () => null as never);
    }
    const cost = w.amount("cost", "The cost of one", { free: true });
    const total = w.amount("value", "The total value", { free: true });
    if (cost === undefined && total === undefined && !w.problems.length) w.bad("cost", "Enter what one cost, or the total value.");
    const value = roundMoney(total ?? (cost ?? 0) * (qty ?? 0), ctx.book.decimals);
    if (value === 0 && !w.problems.length) w.note("cost", "It comes in at no cost, so selling it will show all of the price as profit.");
    const { serials, problem } = cleanSerials(w.v("serials").split(/[,;\n]+/));
    if (problem) w.bad("serials", problem);
    if (item && !problem && qty !== undefined) {
      if (item.trackSerials && serials.length !== qty) w.bad("serials", `${qty} on the shelf need ${qty} serial numbers; there are ${serials.length}.`);
      if (!item.trackSerials && serials.length) w.bad("serials", `${item.name} does not keep serial numbers. Switch them on for the item, or empty this cell.`, "");
    }
    if (item && !item.trackStock) w.note("item", `${item.name} starts to keep stock.`);
    if (item && !r.skipped && !w.problems.length) {
      const twin = seen(String(item.id), r.no);
      if (twin) w.note("item", `Added to row ${twin}, the same item.`);
    }
    return w.done("add", () => ({ itemId: item!.id, qty: qty!, value, serials, turnOn: !item!.trackStock }));
  });
}

function checkOpen(side: "customer" | "supplier", rows: readonly RowIn[], ctx: CheckContext): CheckedRow<OpenOut>[] {
  const groups = new Map<string, KnownContact[]>();
  for (const c of ctx.contacts) (groups.get(c.norm) ?? groups.set(c.norm, []).get(c.norm)!).push(c);
  const near = nearest(ctx.contacts, (c) => c.norm);
  const invoices = new Set(ctx.invoices.map((n) => n.toLowerCase()));
  const bills = new Set(ctx.bills.map((n) => n.toLowerCase()));
  const seen = seenBefore();
  const start = ctx.start ?? "9999-12-31";
  return rows.map((r) => {
    const w = new Row(r, ctx);
    const name = w.v("party").replace(/\s+/g, " ");
    const norm = normName(name) || name.toLowerCase();
    const list = name ? (groups.get(norm) ?? []) : [];
    // two companies of one name: the one that is a customer (or supplier) already
    const sided = list.filter((c) => (side === "customer" ? c.isCustomer : c.isSupplier));
    const contact = list.length === 1 ? list[0] : sided.length === 1 ? sided[0] : undefined;
    if (!name) w.bad("party", `Enter the ${side}.`);
    else if (name.length < 2 || name.length > 200) w.bad("party", `That is not the name of a ${side}.`);
    else if (!contact && list.length > 1) w.bad("party", `${list.length} of your contacts are called ${name}. Give one of them another name first.`);
    else if (!contact) {
      const close = near(norm);
      w.note("party", close ? `${name} is new and is added. Or is it ${close.name}?` : `${name} is new and is added to your ${side}s.`, close?.name);
    }

    const amount = w.amount("amount", "What is still owed", { minus: true });
    if (!w.v("amount")) w.bad("amount", "Enter what is still owed.");
    const currency = w.v("currency").toUpperCase();
    if (currency && currency !== ctx.book.code) w.bad("currency", `This is in ${currency}. Enter the amount in ${ctx.book.code} and empty this cell.`, "");
    if (amount === 0 && !w.problems.length) {
      w.note("amount", "Nothing is owed: not brought in.");
      return w.done<OpenOut>("none", () => null as never);
    }
    const advance = (amount ?? 1) < 0;
    const number = w.text("number", "The number", 40);
    if (!advance && !number && side === "customer") w.bad("number", "Enter the invoice number.");
    let date = readDate(w.v("date"), ctx.dates);
    if (date === null) w.bad("date", `"${w.v("date")}" is not a date.`);
    else if (!date) {
      if (advance) date = dueDateFor(start, -1);
      else w.bad("date", "Enter the date.");
    }
    if (date && ctx.start && date >= ctx.start) w.bad("date", `Your books start on ${longDay(ctx.start)}. Enter papers from that day on as normal ones.`);
    const due = readDate(w.v("due"), ctx.dates);
    if (due === null) w.bad("due", `"${w.v("due")}" is not a date.`);
    if (due && date && due < date) w.bad("due", "It cannot be due before its own date.");
    const termsDays = date && due ? daysBetween(date, due) : (contact?.terms ?? 0);

    if (number && !advance && !r.skipped) {
      const key = side === "customer" ? number.toLowerCase() : `${contact?.id ?? norm}|${number.toLowerCase()}`;
      const twin = seen(key, r.no);
      if (twin) w.bad("number", `${number} is on row ${twin} too.`);
      else if (side === "customer" ? invoices.has(key) : bills.has(key)) w.bad("number", `${number} is in the app already.`);
    }
    if (advance) w.note("amount", side === "customer" ? "An advance: money they paid before an invoice." : "An advance: money you paid before a bill.");
    return w.done("add", () => ({
      contactId: contact?.id ?? null,
      name,
      number,
      date: date!,
      dueDate: due || dueDateFor(date!, termsDays),
      termsDays,
      amount: amount!,
      reference: w.v("reference").slice(0, 60),
    }));
  });
}

function checkTrialBalance(rows: readonly RowIn[], ctx: CheckContext): CheckedRow<TbOut>[] {
  return rows.map((r) => {
    const w = new Row(r, ctx);
    const name = w.text("account", "The account", 200);
    const code = w.v("code").slice(0, 40);
    if (!name) w.bad("account", "Enter the account.");
    const debit = w.amount("debit", "Debit", { minus: true });
    const credit = w.amount("credit", "Credit", { minus: true });
    const balance = w.amount("balance", "Balance", { minus: true });
    const sides = w.v("debit") || w.v("credit");
    const net = sides ? toMilli(debit ?? 0) - toMilli(credit ?? 0) : toMilli(balance ?? 0);
    if (net === 0 && !w.problems.length) {
      // a heading, or an account with nothing on it
      return { ...w.done<TbOut>("none", () => null as never), state: r.skipped ? "skip" : "ok" };
    }
    const typed = Number(w.v("goesTo"));
    const accountId = (typed && ctx.accounts.some((a) => a.id === typed) ? typed : null) ?? suggestAccount({ name, code }, ctx.accounts, ctx.saved);
    if (!accountId) w.bad("goesTo", "Choose which of your accounts this is.");
    const row = w.done("add", () => ({ name, code, debit: net > 0 ? fromMilli(net) : 0, credit: net < 0 ? fromMilli(-net) : 0, accountId: accountId! }));
    return { ...row, values: { ...row.values, goesTo: accountId ? String(accountId) : "" } };
  });
}

export function checkRows<K extends ImportKind>(kind: K, rows: readonly RowIn[], ctx: CheckContext): CheckedRow<OutOf[K]>[] {
  const list = (() => {
    switch (kind as ImportKind) {
      case "customers":
        return checkContacts("customer", rows, ctx);
      case "suppliers":
        return checkContacts("supplier", rows, ctx);
      case "items":
        return checkItems(rows, ctx);
      case "stock":
        return checkStock(rows, ctx);
      case "receivables":
        return checkOpen("customer", rows, ctx);
      case "payables":
        return checkOpen("supplier", rows, ctx);
      case "trial_balance":
        return checkTrialBalance(rows, ctx);
    }
  })();
  return list as CheckedRow<OutOf[K]>[];
}

/** The figures to compare with the old system's own report, for the rows that will be brought in. */
export function totalsOf(kind: ImportKind, rows: readonly CheckedRow<unknown>[], dp: Book["decimals"]): { label: string; amount: number }[] {
  const out = rows.map((r) => r.out).filter(Boolean);
  const sum = (f: (x: never) => number) => roundMoney(fromMilli((out as never[]).reduce((s, x) => s + toMilli(f(x)), 0)), dp);
  if (kind === "stock") return [{ label: "Value", amount: sum((x: StockOut) => x.value) }];
  if (kind === "receivables" || kind === "payables") {
    const owed = sum((x: OpenOut) => Math.max(x.amount, 0));
    const advances = sum((x: OpenOut) => Math.max(-x.amount, 0));
    return [{ label: "Still owed", amount: owed }, ...(advances ? [{ label: "Advances", amount: advances }, { label: "Together", amount: exact(owed - advances) }] : [])];
  }
  if (kind === "trial_balance") return [{ label: "Debit", amount: sum((x: TbOut) => x.debit) }, { label: "Credit", amount: sum((x: TbOut) => x.credit) }];
  return [];
}

/** Required fields the file has no column for: until they are chosen no row can be checked. */
export function missingFields(kind: ImportKind, columns: Record<string, number>, fields: readonly ImportField[]): string[] {
  const none = fields.filter((f) => f.required && columns[f.key] === undefined).map((f) => f.label);
  if (kind === "trial_balance" && columns.balance === undefined && (columns.debit === undefined || columns.credit === undefined)) none.push("Debit and Credit (or Balance)");
  if (kind === "stock" && columns.cost === undefined && columns.value === undefined) none.push("Cost of one (or Total value)");
  return none;
}
