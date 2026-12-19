import "dotenv/config";
import { SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readList, csvDelimiter } from "@/lib/import-center/file";
import { fieldsOf, KINDS, type ImportKind } from "@/lib/import-center/kinds";
import { dateOrder, guessColumns, headingKey, isFooter, nearest, readAmount, readDate, readDays, readYes } from "@/lib/import-center/read";
import type { Access } from "@/lib/auth/session";
import { adminQuery, closeAdmin, createTestOrg, setTestAccess } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers() }));

const ALL = { prices: true, costs: true, stock: true, serials: true };
const csv = (text: string | Buffer, name = "list.csv") => new File([text as BlobPart], name);
const guess = (kind: ImportKind, headers: string[]) => {
  const c = guessColumns(headers, fieldsOf(kind, ALL));
  return Object.fromEntries(Object.entries(c).map(([k, i]) => [k, headers[i]]));
};

describe("reading what people have in their files (no database)", () => {
  it("reads amounts as other systems write them", () => {
    for (const [text, n] of [
      ["1,234.50", 1234.5],
      ["(200.00)", -200],
      ["-50", -50],
      ["50-", -50],
      ["AED 75", 75],
      ["OMR 1,234.565", 1234.565],
      ["12.5 ر.ع.", 12.5],
      ["د.إ 99", 99],
      ["١٬٢٣٤٫٥", 1234.5],
      ["700 Cr", -700],
      ["700.00 Dr", 700],
      ["", 0],
      ["-", 0],
    ] as const)
      expect(readAmount(text), text).toBe(n);
    for (const text of ["abc", "12 pcs each", "1.2.3", "N/A"]) expect(readAmount(text), text).toBeNull();
  });

  it("reads dates, and which way round they are", () => {
    for (const [text, day] of [
      ["2026-12-05", "2026-12-05"],
      ["05/12/2026", "2026-12-05"],
      ["5.12.26", "2026-12-05"],
      ["05 Dec 2026", "2026-12-05"],
      ["5-Dec-26", "2026-12-05"],
      ["December 5, 2026", "2026-12-05"],
      ["2026-12-05T00:00:00.000Z", "2026-12-05"],
      ["46361", "2026-12-05"],
      ["٠٥/١٢/٢٠٢٦", "2026-12-05"],
    ] as const)
      expect(readDate(text, "dmy"), text).toBe(day);
    expect(readDate("12/05/2026", "mdy")).toBe("2026-12-05");
    expect(readDate("31/02/2026", "dmy")).toBeNull();
    expect(readDate("soon", "dmy")).toBeNull();
    expect(readDate("", "dmy")).toBe("");
    expect(dateOrder(["03/04/2026", "03/25/2026"])).toBe("mdy");
    expect(dateOrder(["03/04/2026", "25/03/2026"])).toBe("dmy");
  });

  it("reads yes, no and days to pay", () => {
    expect([readYes("Yes"), readYes("inventory"), readYes("Service"), readYes("no"), readYes(""), readYes("maybe")]).toEqual([true, true, false, false, undefined, null]);
    expect([readDays("Net 30"), readDays("45"), readDays("Due on Receipt"), readDays("60 Days"), readDays(""), readDays("later")]).toEqual([30, 45, 0, 60, undefined, null]);
  });

  it("matches the headings of other systems", () => {
    expect(headingKey("Invoice No.")).toBe("invoiceno");
    // Zoho Books
    expect(guess("customers", ["Contact ID", "Display Name", "Company Name", "Phone", "Payment Terms", "Billing Address", "Billing City", "Tax Registration Number", "Credit Limit"])).toMatchObject({ name: "Display Name", taxNumber: "Tax Registration Number", city: "Billing City", terms: "Payment Terms", street: "Billing Address", limit: "Credit Limit" });
    expect(guess("receivables", ["Date", "Transaction#", "Type", "Status", "Customer Name", "Due Date", "Amount", "Balance Due"])).toMatchObject({ party: "Customer Name", number: "Transaction#", date: "Date", due: "Due Date", amount: "Balance Due" });
    // QuickBooks
    expect(guess("items", ["Product/Service Name", "Type", "SKU", "Sales Description", "Sales Price / Rate", "Purchase Cost"])).toMatchObject({ name: "Product/Service Name", sku: "SKU", kind: "Type", purchasePrice: "Purchase Cost" });
    expect(guess("trial_balance", ["Account", "Debit", "Credit"])).toEqual({ account: "Account", debit: "Debit", credit: "Credit" });
    // Tally
    expect(guess("payables", ["Date", "Ref. No.", "Party's Name", "Pending Amount", "Due on"])).toEqual({ party: "Party's Name", number: "Ref. No.", date: "Date", due: "Due on", amount: "Pending Amount" });
    expect(guess("trial_balance", ["Particulars", "Closing Balance Debit", "Closing Balance Credit"])).toEqual({ account: "Particulars", debit: "Closing Balance Debit", credit: "Closing Balance Credit" });
    // Odoo
    expect(guess("stock", ["Internal Reference", "Product", "On Hand", "Average Cost"])).toMatchObject({ item: "Internal Reference", qty: "On Hand", cost: "Average Cost" });
    // Arabic
    expect(guess("customers", ["اسم العميل", "الرقم الضريبي", "الهاتف", "المدينة"])).toEqual({ name: "اسم العميل", taxNumber: "الرقم الضريبي", phone: "الهاتف", city: "المدينة" });
    // our own template finds every column of every kind
    for (const [kind, def] of Object.entries(KINDS)) {
      const fields = def.fields.filter((f) => f.type !== "account");
      expect(Object.keys(guessColumns(fields.map((f) => f.label), def.fields)).sort(), kind).toEqual(fields.map((f) => f.key).sort());
    }
  });

  it("finds the list under a report's titles and leaves its totals out", async () => {
    const text = "Muttrah LLC,,\nTrial Balance,As of 31/12/2026,\n\nAccount,Account Code,Net Debit,Net Credit\nAccounts Receivable,1200,\"15,750.000\",\nBank,1001,40000,\nTotal assets,,55750,\nEquity,3000,,55750\nTotal,,55750,55750\n";
    const r = await readList(csv(text), "trial_balance", fieldsOf("trial_balance", ALL));
    if ("sheets" in r) throw new Error("one list");
    expect(r.rows.map((x) => x.cells[0])).toEqual(["Accounts Receivable", "Bank", "Equity"]);
    expect(r.rows[0].no).toBe(5);
    // a company called Total is not a total
    expect(isFooter(["Total Energies LLC", "5"])).toBe(false);
    expect(isFooter(["Total:", "5"])).toBe(true);
  });

  it("reads semicolons, Excel's Unicode text and the old Arabic encoding, and says what it cannot read", async () => {
    expect(csvDelimiter("Name;Phone\nA;1")).toBe(";");
    const f = fieldsOf("customers", ALL);
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Name\tPhone\nشركة النور\t123\n", "utf16le")]);
    const r = await readList(csv(utf16), "customers", f);
    expect("rows" in r && r.rows[0].cells).toEqual(["شركة النور", "123"]);
    // "النور" in windows-1256
    const old = Buffer.concat([Buffer.from("Name,Phone\n"), Buffer.from([0xc7, 0xe1, 0xe4, 0xe6, 0xd1]), Buffer.from(",5\n")]);
    const o = await readList(csv(old), "customers", f);
    expect("rows" in o && o.rows[0].cells[0]).toBe("النور");
    await expect(readList(csv(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])), "customers", f)).rejects.toThrow(/save it as .xlsx/);
    await expect(readList(csv(""), "customers", f)).rejects.toThrow(/empty/);
    await expect(readList(csv("Name,Phone\n"), "customers", f)).rejects.toThrow(/No list/);
  });

  it("finds a name that is nearly the same", () => {
    const find = nearest(["al noor trading", "gulf build", "desert rose"], (x) => x);
    expect(find("al nour trading")).toBe("al noor trading");
    expect(find("oman cables")).toBeNull();
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("bringing files in (throwaway companies)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/import/actions");
  let L: typeof import("@/lib/import-center/load");
  let AG: typeof import("@/lib/import-center/agreement");
  let O: typeof import("@/lib/org");
  let S: typeof import("@/lib/access/guard");
  let UP: typeof import("@/app/api/import/route");
  const tag = `ZZIMP${Date.now()}`;
  const START = "2026-12-01";
  let omani = 0, emirati = 0, owner = 0, seller = 0, other = 0;

  const as = async (id: number, org: number) => {
    mockOrg.id = org;
    const [u] = await db.select().from(schema.users).where(D.eq(schema.users.id, id));
    cookieValue = await new SignJWT({ name: u.name, email: u.email, role: u.role, sv: u.sessionVersion }).setProtectedHeader({ alg: "HS256" }).setSubject(String(id)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const access = async () => (await S.allowed("books.edit")) as Access;
  /** A file through the real upload route. */
  const upload = async (kind: ImportKind, text: string | Buffer, name?: string) => {
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", csv(text, name));
    const res = await UP.POST({ formData: async () => form } as never);
    return { status: res.status, ...((await res.json()) as { id?: number; error?: string; sheets?: string[] }) };
  };
  const up = async (kind: ImportKind, text: string) => {
    const r = await upload(kind, text);
    if (!r.id) throw new Error(r.error);
    return r.id;
  };
  const check = async (id: number) => {
    const a = await access();
    return O.withOrg(a.orgId, async (tx) => L.checkBatch(tx, a, await L.getBatch(tx, a, id)));
  };
  const says = async (id: number) => (await check(id)).rows.map((r) => ({ state: r.state, does: r.does, text: [...r.problems, ...r.notes].map((p) => p.text).join(" "), use: [...r.problems, ...r.notes].map((p) => p.use).find((u) => u !== undefined), id: r.id }));
  const state = async () => {
    const a = await access();
    return O.withOrg(a.orgId, (tx) => AG.openingState(tx, a));
  };
  const count = async (table: "contacts" | "items" | "invoices" | "bills" | "payments") => (await db.select({ n: D.sql<number>`count(*)::int` }).from(schema[table] as typeof schema.contacts))[0].n;

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/import/actions");
    L = await import("@/lib/import-center/load");
    AG = await import("@/lib/import-center/agreement");
    O = await import("@/lib/org");
    S = await import("@/lib/access/guard");
    UP = await import("@/app/api/import/route");
    const setup = await import("@/lib/ledger/setup");
    const mk = async (org: number, name: string, role: string) => {
      mockOrg.id = org;
      const [u] = await db.insert(schema.users).values({ name: `${tag} ${name}`, email: `${tag}-${name}@example.test`.toLowerCase(), passwordHash: "x", role: role as "admin" }).returning({ id: schema.users.id });
      await db.insert(schema.attendancePunches).values({ userId: u.id, day: (await import("@/lib/dates")).dubaiToday() });
      return u.id;
    };
    omani = (await createTestOrg({ name: `${tag} OM`, country: "OM", emirate: "muscat", vatFrom: "2021-04-16" }))[0].id;
    await adminQuery("UPDATE organizations SET base_currency = 'OMR', tax_regime = 'OM_VAT' WHERE id = $1", [omani]);
    emirati = (await createTestOrg({ name: `${tag} AE` }))[0].id;
    owner = await mk(omani, "owner", "admin");
    seller = await mk(omani, "seller", "sales");
    other = await mk(emirati, "other", "admin");
    for (const org of [omani, emirati]) {
      mockOrg.id = org;
      await setup.ledgerReady(org);
      await db.update(schema.accountingSettings).set({ cutoverDate: START }).where(D.eq(schema.accountingSettings.organizationId, org));
    }
    await as(owner, omani);
    return closeAdmin;
  });

  it("refuses who may not: a sales person with only their own records, and another company", async () => {
    await as(seller, omani);
    expect(await upload("customers", "Name,Phone\nA Co,1\n")).toMatchObject({ status: 403 });
    expect(await upload("trial_balance", "Account,Debit,Credit\nBank,1,\n")).toMatchObject({ status: 403 });
    await as(owner, omani);
    const id = await up("customers", "Name,Phone\nA Co,1\n");
    await as(other, emirati);
    await expect(A.testImport(id)).rejects.toThrow(/not here any more/);
    await expect(A.saveCell(id, 1, "name", "x")).rejects.toThrow(/not here any more/);
    await as(owner, omani);
    await A.throwAwayFile(id);
    cookieValue = undefined;
    expect((await upload("customers", "Name,Phone\nA Co,1\n")).status).toBe(401);
    await as(owner, omani);
  });

  it("customers: checks each row, a test run saves nothing, and what was imported can be taken back", async () => {
    const before = await count("contacts");
    const id = await up(
      "customers",
      `Display Name,VATIN,Phone,Billing City,Payment Terms,Credit Limit,Email,Salesperson\n${tag} Seeb Contracting LLC,OM1100012345,+968 9111 2222,Seeb,Net 30,1500.500,info@seeb.test,${tag} seller\n${tag} Nizwa Stores,,,Nizwa,later,,,\n${tag} Seeb Contracting L.L.C.,,,,,,,\n${tag} Sohar Steel,12,,Sohar,Cash,,not-an-email,Nobody\n`,
    );
    const s = await says(id);
    expect(s[0]).toMatchObject({ state: "ok", does: "add" });
    expect(s[1]).toMatchObject({ state: "bad" });
    expect(s[1].text).toMatch(/Days to pay: "later"/);
    expect(s[2].text).toMatch(/same company as row 2/);
    expect(s[3]).toMatchObject({ state: "bad" });
    await expect(A.testImport(id)).rejects.toThrow(/3 rows need your attention/);
    await A.saveCell(id, s[1].id, "terms", "45");
    await A.saveCell(id, s[3].id, "taxNumber", "");
    await A.saveCell(id, s[3].id, "email", "");
    await A.skipRows(id, "bad", true);
    expect(await A.testImport(id)).toMatchObject({ added: 3, skipped: 1 });
    expect(await count("contacts")).toBe(before);
    expect(await A.doImport(id)).toMatchObject({ added: 3, skipped: 1 });
    await expect(A.doImport(id)).rejects.toThrow(/already/);
    const [c] = await db.select().from(schema.contacts).where(D.eq(schema.contacts.name, `${tag} Seeb Contracting LLC`));
    expect(c).toMatchObject({ taxNumber: "OM1100012345", city: "Seeb" });
    const [k] = await db.select().from(schema.contactCustomers).where(D.eq(schema.contactCustomers.contactId, c.id));
    expect(k).toMatchObject({ termsDays: 30, creditLimit: 1500.5 });

    await A.takeBackImport(id);
    expect(await count("contacts")).toBe(before);
    await expect(A.takeBackImport(id)).rejects.toThrow(/already/);
  });

  it("a supplier who is a customer already becomes both, and taking it back leaves the customer", async () => {
    const cust = await up("customers", `Name,Phone\n${tag} Both Ways,\n`);
    await A.doImport(cust);
    const n = await count("contacts");
    const sup = await up("suppliers", `Vendor Name,IBAN\n${tag} Both Ways,OM81 0180 0000 0129 9123 456\n`);
    expect((await says(sup))[0].text).toMatch(/becomes a supplier too/);
    expect(await A.doImport(sup)).toMatchObject({ added: 0, also: 1 });
    expect(await count("contacts")).toBe(n);
    // the customer import can be taken back only after the supplier one, or it would take the supplier with it
    await A.takeBackImport(sup);
    const [c] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(D.eq(schema.contacts.name, `${tag} Both Ways`));
    expect(await db.select().from(schema.contactSuppliers).where(D.eq(schema.contactSuppliers.contactId, c.id))).toHaveLength(0);
    expect(await db.select().from(schema.contactCustomers).where(D.eq(schema.contactCustomers.contactId, c.id))).toHaveLength(1);
  });

  it("items: new categories, prices with three decimals, and changing the ones that are here only when asked", async () => {
    const id = await up("items", `Item Name,SKU,Category Name,Selling Price,Purchase Price,Usage Unit,Tax Percentage,Product Type\n${tag} Cement,${tag}-CEM,${tag} Building,2.750,2.100,bag,5,goods\n${tag} Sand,${tag}-SND,${tag} Building,12.5,9,m3,0,goods\n${tag} Delivery,${tag}-DEL,,15,,trip,5,service\n${tag} Odd,${tag}-ODD,,1.2345,,pcs,7,goods\n`);
    const s = await says(id);
    expect(s[0].text).toMatch(/New category/);
    expect(s[3]).toMatchObject({ state: "bad", use: "1.235" });
    expect(s[3].text).toMatch(/not a rate of your country/);
    await A.skipRows(id, [s[3].id], true);
    expect(await A.doImport(id)).toMatchObject({ added: 3, categories: 1 });
    const bySku = async (k: string) => (await db.select().from(schema.items).where(D.eq(schema.items.sku, `${tag}-${k}`)))[0];
    expect(await bySku("CEM")).toMatchObject({ salePrice: 2.75, purchasePrice: 2.1, unit: "bag", taxCode: "SR", trackStock: true });
    expect(await bySku("SND")).toMatchObject({ taxCode: "ZR" });
    expect(await bySku("DEL")).toMatchObject({ kind: "service", trackStock: false });

    const two = await up("items", `SKU,Item Name,Selling Price,Barcode,Bigger unit,How many in it,Its barcode\n${tag}-CEM,${tag} Cement 50 kg,3,${tag}1,pallet,40,${tag}2\n`);
    expect((await says(two))[0]).toMatchObject({ does: "none" });
    await expect(A.testImport(two)).rejects.toThrow(/nothing new/);
    await A.saveImportOptions(two, { update: true });
    expect(await A.doImport(two)).toMatchObject({ changed: 1, added: 0 });
    expect(await bySku("CEM")).toMatchObject({ name: `${tag} Cement 50 kg`, salePrice: 3, unit: "bag", barcode: `${tag}1`, units: [{ name: "pallet", per: 40, salePrice: null, purchasePrice: null, barcode: `${tag}2` }] });
    await A.takeBackImport(two);
    expect(await bySku("CEM")).toMatchObject({ name: `${tag} Cement`, salePrice: 2.75, barcode: "", units: [] });
  });

  it("stock, unpaid papers and advances, then the trial balance: what agrees is booked, to three decimals", async () => {
    const stock = await up("stock", `SKU,Stock On Hand,Inventory Asset Value\n${tag}-CEM,100,210.250\n${tag}-SND,2.5,22.500\n${tag}-DEL,1,5\nnothing like it,4,1\n`);
    const st = await says(stock);
    expect(st.map((x) => x.state)).toEqual(["ok", "ok", "bad", "bad"]);
    await A.skipRows(stock, "bad", true);
    expect(await A.doImport(stock)).toMatchObject({ items: 2, value: 232.75 });

    const inv = await up("receivables", `Customer Name,Invoice Number,Invoice Date,Due Date,Balance Due\n${tag} Both Ways,${tag}-1,15/11/2026,15/12/2026,100.125\n${tag} Both Way,${tag}-2,20/11/2026,,50\n${tag} Both Ways,${tag}-2,20/11/2026,,50\n${tag} Both Ways,${tag}-3,02/12/2026,,5\n${tag} Both Ways,,,,-20.500\n`);
    const r = await says(inv);
    expect(r[1].text).toMatch(/is it .*Both Ways/);
    expect(r[2].text).toMatch(/row 3 too/);
    expect(r[3].text).toMatch(/books start/);
    expect(r[4].text).toMatch(/advance/);
    await A.saveCell(inv, r[1].id, "party", r[1].use!);
    await A.skipRows(inv, "bad", true);
    expect(await A.doImport(inv)).toMatchObject({ papers: 2, owed: 150.125, advances: 1, advanced: 20.5, contacts: 0, skipped: 2 });

    const bill = await up("payables", `Vendor Name,Bill Number,Bill Date,Balance Due\n${tag} Quarry,Q-9,01/11/2026,300\n`);
    expect(await A.doImport(bill)).toMatchObject({ papers: 1, owed: 300, contacts: 1 });

    // receivables 129.625 = 150.125 less the advance; stock 232.750; payables 300
    const tbText = (bank: string) => `Account,Debit,Credit\nAccounts Receivable,129.625,\nInventory Asset,232.750,\nBank,${bank},\nAccounts Payable,,300\nShare capital,,1000\nStrange account,10.000,\nTotal,1300,1300\n`;
    const tb = await up("trial_balance", tbText("900"));
    const t = await check(tb);
    expect(t.rows.filter((x) => x.state === "bad").map((x) => x.values.account)).toEqual(["Strange account"]);
    const rent = t.ctx.accounts.find((a) => a.systemKey === "exp_rent")!;
    await A.saveCell(tb, t.rows.find((x) => x.state === "bad")!.id, "goesTo", String(rent.id));
    await A.doImport(tb);
    let o = await state();
    expect(o.agreements.map((a) => [a.key, a.difference])).toEqual([
      ["trial", -27.625],
      ["customers", 0],
      ["suppliers", 0],
      ["stock", 0],
    ]);
    await expect(A.postOpeningEntry(false)).rejects.toThrow(/Not everything agrees/);
    // the right file takes its place, and remembers the account chosen before
    const again = await up("trial_balance", tbText("927.625"));
    expect((await says(again)).every((x) => x.state === "ok")).toBe(true);
    await A.doImport(again);
    o = await state();
    expect(o.agreements.every((a) => a.difference === 0)).toBe(true);
    const posted = await A.postOpeningEntry(false);
    await (await import("./helpers/books")).booksAgree(mockOrg.id);
    o = await state();
    expect(o.posted?.number).toBe(posted.number);
    expect(o.equity).toBe(0);
    const bal = async (key: string) => Number((await db.execute<{ b: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${omani} AND a.system_key = ${key}`)).rows[0].b);
    expect([await bal("ar"), await bal("customer_advances"), await bal("ap"), await bal("inventory"), await bal("bank")]).toEqual([150.125, -20.5, -300, 232.75, 927.625]);

    // booked: nothing in it can be taken back until the entry is reversed
    await expect(A.takeBackImport(inv)).rejects.toThrow(/opening balances are already posted/);
    const { reverseJournal } = await import("@/app/(app)/journals/actions");
    await reverseJournal(o.posted!.id, { reason: "Again" });
    await A.takeBackImport(inv);
    expect((await state()).agreements.find((a) => a.key === "customers")?.difference).toBe(129.625);
    await A.takeBackImport(bill);
    await A.takeBackImport(stock);
    expect(await count("invoices")).toBe(0);
    expect(await count("bills")).toBe(0);
    expect(await bal("inventory")).toBe(0);
  });

  it("an import that is in use is not taken back, and says why", async () => {
    const id = await up("customers", `Name,Phone\n${tag} In Use,1\n`);
    await A.doImport(id);
    const [c] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(D.eq(schema.contacts.name, `${tag} In Use`));
    const inv = await up("receivables", `Customer,Invoice Number,Date,Balance\n${tag} In Use,${tag}-U,01/11/2026,10\n`);
    await A.doImport(inv);
    await expect(A.takeBackImport(id)).rejects.toThrow(/In Use has an invoice/);
    const { recordPayment } = await import("@/app/(app)/invoices/actions");
    const [i] = await db.select({ id: schema.invoices.id }).from(schema.invoices).where(D.eq(schema.invoices.companyId, c.id));
    await recordPayment(i.id, { paidOn: START, amount: 4, method: "cash" });
    await expect(A.takeBackImport(inv)).rejects.toThrow(/has payments/);
  });

  it("without stock, no stock list is offered; another file of the kind takes the place of the open one", async () => {
    await as(other, emirati);
    const { FEATURES } = await import("@/modules");
    await setTestAccess(emirati, { features: FEATURES.map((f) => f.key).filter((k) => !["stock", "serials"].includes(k)) });
    expect(L.importKinds(await access())).not.toContain("stock");
    const one = await up("items", "Name,Unit\nA,pcs\n");
    const two = await up("items", "Name,Unit\nB,pcs\n");
    await expect(A.testImport(one)).rejects.toThrow(/not here any more/);
    const r = await A.doImport(two);
    expect(r).toMatchObject({ added: 1 });
    const [i] = await db.select().from(schema.items).where(D.eq(schema.items.name, "B"));
    expect(i.trackStock).toBe(false);
    // the wrong currency is stopped
    const inv = await up("receivables", "Customer,Invoice Number,Date,Balance,Currency\nX Co,1,01/11/2026,10,USD\n");
    expect((await says(inv))[0]).toMatchObject({ state: "bad", use: "" });
  });
});
