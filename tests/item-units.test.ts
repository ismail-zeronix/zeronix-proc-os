import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asUnit, baseQty, lineUnit, priceInUnit, qtyText, unitChoices, unitsProblem, type ItemUnit } from "@/lib/item-units";
import { newContact } from "./helpers/contacts";
import { createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

const carton = (o: Partial<ItemUnit> = {}): ItemUnit => ({ name: "carton", per: 24, salePrice: 220, purchasePrice: 132, barcode: "", ...o });

describe("units of an item", () => {
  it("counts a line in the item's own unit, and a part of a carton comes out whole", () => {
    expect(baseQty({ qty: 2, unitPer: 24 })).toBe(48);
    expect(baseQty({ qty: 0.417, unitPer: 24 })).toBe(10);
    expect(baseQty({ qty: 0.333, unitPer: 1000 })).toBe(333);
    expect(baseQty({ qty: 1.5, unitPer: 2.5 })).toBe(3.75);
    expect(baseQty({ qty: 0.75 })).toBe(0.75);
    // every number of pieces of a carton survives being written as a part of it
    for (const per of [6, 12, 24, 48, 144]) for (let n = 1; n <= per; n++) expect(baseQty({ qty: Math.round((n / per) * 1000) / 1000, unitPer: per })).toBe(n);
  });

  it("says an amount in cartons only when it is whole cartons", () => {
    const l = { unit: "carton", unitPer: 24 };
    expect(asUnit(48, l, "pcs")).toEqual({ qty: 2, unit: "carton", unitPer: 24 });
    expect(asUnit(12, l, "pcs")).toEqual({ qty: 0.5, unit: "carton", unitPer: 24 });
    expect(asUnit(10, l, "pcs")).toEqual({ qty: 10, unit: "pcs", unitPer: 1 });
  });

  it("gives a unit without a price the item's own, times as many", () => {
    const it = { unit: "pcs", salePrice: 10, purchasePrice: null, units: [carton(), carton({ name: "pallet", per: 960, salePrice: null, purchasePrice: null })] };
    expect(unitChoices(it)).toEqual([
      { name: "pcs", per: 1, salePrice: 10, purchasePrice: null },
      { name: "carton", per: 24, salePrice: 220, purchasePrice: 132 },
      { name: "pallet", per: 960, salePrice: 9600, purchasePrice: null },
    ]);
  });

  it("changes the price with the unit: the list price of each, or the typed one per piece", () => {
    const pcs = { list: 10, per: 1 };
    const box = { list: 220, per: 24 };
    expect(priceInUnit("10", pcs, box, 2)).toBe("220");
    expect(priceInUnit("", pcs, box, 2)).toBe("220");
    expect(priceInUnit("9.50", pcs, box, 2)).toBe("228");
    expect(priceInUnit("228", box, pcs, 2)).toBe("9.5");
    expect(priceInUnit("1.005", { list: null, per: 1 }, { list: null, per: 24 }, 3)).toBe("24.12");
    expect(priceInUnit("", { list: null, per: 1 }, { list: null, per: 24 }, 3)).toBe("");
  });

  it("refuses units that cannot be", () => {
    expect(unitsProblem("pcs", "1", [carton({ barcode: "2" })])).toBeNull();
    expect(unitsProblem("pcs", "", [carton({ name: "PCS" })])).toMatch(/twice/);
    expect(unitsProblem("pcs", "", [carton(), carton()])).toMatch(/twice/);
    expect(unitsProblem("pcs", "", [carton({ per: 1 })])).toMatch(/more than 1/);
    expect(unitsProblem("pcs", "77", [carton({ barcode: "77" })])).toMatch(/Barcode 77 is there twice/);
  });

  it("keeps the words of a typed line, but not a count", () => {
    expect(lineUnit({ itemId: null, unit: "trip", unitPer: 5 })).toEqual({ unit: "trip", unitPer: 1 });
    expect(lineUnit({ itemId: 3 })).toEqual({ unit: "", unitPer: 1 });
    expect(qtyText({ qty: 10, unit: "carton" })).toBe("10 carton");
    expect(qtyText({ qty: 3 })).toBe("3");
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("units and barcodes (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let IA: typeof import("@/app/(app)/items/actions");
  let ID: typeof import("@/lib/items-data");
  let INV: typeof import("@/app/(app)/invoices/actions");
  let N: typeof import("@/app/(app)/invoices/note-actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let PO: typeof import("@/app/(app)/purchase-orders/actions");
  let PD: typeof import("@/lib/purchase-orders-data");
  const tag = `ZZU${Date.now()}`;
  const P = `${tag}P`, C = `${tag}C`;
  const people: Record<string, number> = {};
  let orgId = 0, supplierId = 0, companyId = 0, pen = 0, today = "", n = 0;

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: who, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const item = async (id = pen) => (await db.select().from(schema.items).where(D.eq(schema.items.id, id)))[0];
  const inCartons = { itemId: 0, unit: "carton", unitPer: 24 };
  const bill = (lines: object[], o: object = {}) => B.createBill({ supplierId, supplierRef: `S-${++n}`, billDate: today, termsDays: 30, category: "cogs", lines: lines.map((l) => ({ description: "Pen", taxCode: "SR", unitCost: 132, qty: 1, ...l })), ...o });
  const invoice = (lines: object[]) => INV.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: lines.map((l) => ({ description: "Pen", lineKind: "product" as const, unitPrice: 220, qty: 1, ...l })) });
  const invoiceLines = (id: number) => db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, id));

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    IA = await import("@/app/(app)/items/actions");
    ID = await import("@/lib/items-data");
    INV = await import("@/app/(app)/invoices/actions");
    N = await import("@/app/(app)/invoices/note-actions");
    B = await import("@/app/(app)/bills/actions");
    PO = await import("@/app/(app)/purchase-orders/actions");
    PD = await import("@/lib/purchase-orders-data");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    for (const role of ["owner", "accountant", "sales"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role, sessionVersion: 1 }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("owner");
    await db.update(schema.accountingSettings).set({ cutoverDate: today, stockStart: today, negativeStock: "block" }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" }).onConflictDoUpdate({ target: [schema.settings.organizationId, schema.settings.key], set: { value: "100000000000003" } });
    supplierId = await newContact({ name: `${tag} Supplier` }, "supplier");
    companyId = await newContact({ name: `${tag} Customer` }, "customer");
    pen = (await IA.saveItem({ name: `${tag} Pen`, sku: `${tag}-PEN`, unit: "pcs", trackStock: true, salePrice: 10, purchasePrice: 6, barcode: ` ${P.slice(0, 4)} ${P.slice(4)} `, units: [carton({ barcode: C })] })).id;
    inCartons.itemId = pen;
  });
  afterAll(() => {
    mockOrg.id = 0;
  });

  it("the database counts a line the same way as the forms", async () => {
    const { ownQty } = await import("@/lib/item-units-sql");
    const pairs = [[2, 24], [0.417, 24], [0.333, 1000], [1.5, 2.5], [0.75, 1], [10.007, 6], [3.1, 7], [0.001, 24]];
    const r = await db.execute<{ own: number }>(D.sql`SELECT ${ownQty("l")}::float AS own FROM (VALUES ${D.sql.join(pairs.map(([q, p], i) => D.sql`(${i}::int, ${q}::numeric(13,3), ${p}::numeric(13,3))`), D.sql`, `)}) l(n, qty, unit_per) ORDER BY l.n`);
    expect(r.rows.map((x) => Number(x.own))).toEqual(pairs.map(([qty, unitPer]) => baseQty({ qty, unitPer })));
  });

  it("a barcode is one item and one unit in the company, and a scan finds both", async () => {
    expect(await item()).toMatchObject({ barcode: P, units: [{ name: "carton", per: 24, barcode: C }] });
    const all = { costs: true, prices: true };
    expect((await ID.searchItems(C, all))[0]).toMatchObject({ id: pen, exact: true, scanned: "carton" });
    expect((await ID.searchItems(P, all))[0]).toMatchObject({ id: pen, exact: true, scanned: null });
    expect((await ID.searchItems(`${tag} pe`, all))[0]).toMatchObject({ id: pen, exact: false, scanned: null });
    for (const code of [P, C]) {
      await expect(IA.saveItem({ name: "Other", barcode: code })).rejects.toThrow(/already on .*Pen/);
      await expect(IA.saveItem({ name: "Other", units: [carton({ barcode: code })] })).rejects.toThrow(/already on .*Pen/);
    }
    // saving the item again with its own codes is fine
    await IA.saveItem({ id: pen, name: `${tag} Pen`, sku: `${tag}-PEN`, unit: "pcs", trackStock: true, salePrice: 10, purchasePrice: 6, barcode: P, units: [carton({ barcode: C })] });
  });

  it("prices of every unit stay with those who may see them, and a save by others keeps them", async () => {
    const [x] = await ID.searchItems(C, { costs: false, prices: true });
    expect(x.units).toEqual([
      { name: "pcs", per: 1, salePrice: 10, purchasePrice: null },
      { name: "carton", per: 24, salePrice: 220, purchasePrice: null },
    ]);
    expect((await ID.searchItems(C, { costs: false, prices: false }))[0].units.every((u) => u.salePrice === null && u.purchasePrice === null)).toBe(true);
    // a form that knows no units leaves them alone
    await IA.saveItem({ id: pen, name: `${tag} Pen`, sku: `${tag}-PEN`, unit: "pcs", trackStock: true, salePrice: 10, purchasePrice: 6, barcode: P });
    expect((await item()).units).toEqual([carton({ barcode: C })]);
  });

  it("cartons bought and sold move pieces, at the cost of a piece", async () => {
    const b = await bill([{ ...inCartons, qty: 3 }]);
    expect(await item()).toMatchObject({ onHand: 72, avgCost: 5.5, stockValue: 396 });
    const [line] = await db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, b.id));
    expect(line).toMatchObject({ qty: 3, unit: "carton", unitPer: 24 });
    await invoice([{ ...inCartons, qty: 1 }]);
    expect(await item()).toMatchObject({ onHand: 48, stockValue: 264 });
    await invoice([{ ...inCartons, qty: 0.417 }, { itemId: pen, unit: "pcs", unitPer: 1, qty: 2, unitPrice: 10 }]);
    expect(await item()).toMatchObject({ onHand: 36, stockValue: 198 });
    await expect(invoice([{ ...inCartons, qty: 2 }])).rejects.toThrow(/Only 36 pcs .* needs 48/);
  });

  it("a few pieces of a carton come back as pieces, and the rest of the invoice brings back what is left", async () => {
    const { id } = await invoice([{ ...inCartons, qty: 1 }]);
    expect((await item()).onHand).toBe(12);
    const [line] = await invoiceLines(id);
    await N.createCreditNote(id, { issueDate: today, reason: "Ten came back", goodsBack: true, lines: [{ itemId: line.id, qty: 10, unitPrice: 9.16, pieces: true, qtyBack: 10 }] });
    expect((await item()).onHand).toBe(22);
    const [note] = await db.select({ i: schema.creditNoteItems }).from(schema.creditNoteItems).innerJoin(schema.creditNotes, D.eq(schema.creditNotes.id, schema.creditNoteItems.creditNoteId)).where(D.eq(schema.creditNotes.invoiceId, id));
    expect(note.i).toMatchObject({ qty: 10, unit: "pcs", unitPer: 1, unitPrice: 9.16 });
    const { writeCreditNote } = await import("@/lib/ledger/notes");
    const { setTxOrg } = await import("@/lib/org");
    await db.transaction(async (tx) => {
      await setTxOrg(tx, orgId);
      const [inv] = await tx.select().from(schema.invoices).where(D.eq(schema.invoices.id, id));
      const r = await writeCreditNote(tx, orgId, people.owner, inv, { date: today, reason: "The rest", goodsBack: true, lines: null });
      expect(r).toMatchObject({ cleared: true, subtotal: 128.4 });
    });
    expect((await item()).onHand).toBe(36);
  });

  it("pieces of a carton go back to the supplier", async () => {
    const b = await bill([{ ...inCartons, qty: 1 }]);
    const [line] = await db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, b.id));
    await N.createDebitNote(b.id, { issueDate: today, reason: "Four were broken", goodsBack: true, lines: [{ itemId: line.id, qty: 4, unitPrice: 5.5, pieces: true }] });
    expect(await item()).toMatchObject({ onHand: 56, stockValue: 308 });
  });

  it("an order in cartons is received in pieces, and the rest is offered in whole cartons", async () => {
    const line = { description: "Pen", ...inCartons, qty: 3, unitCost: 132, taxCode: "SR" };
    const r = await PO.savePurchaseOrder(null, { supplierId, orderDate: today, expectedOn: null, termsDays: 30, orderId: null, lines: [line] });
    const of = async () => (await PD.getPurchaseOrder(r.id))!.lines[0];
    expect(await of()).toMatchObject({ unit: "carton", unitPer: 24, billed: 0, left: 3, leftOwn: 72 });
    expect((await PD.comingOfItem(pen)).map((c) => c.left)).toEqual([72]);
    const poItemId = (await of()).id;
    await bill([{ itemId: pen, unit: "pcs", unitPer: 1, qty: 24, unitCost: 5.5, poItemId }], { purchaseOrderId: r.id });
    expect(await of()).toMatchObject({ billed: 1, left: 2, leftOwn: 48 });
    await bill([{ itemId: pen, unit: "pcs", unitPer: 1, qty: 10, unitCost: 5.5, poItemId }], { purchaseOrderId: r.id });
    expect(await of()).toMatchObject({ leftOwn: 38 });
    const { billFromOrder } = await import("@/lib/purchase-orders-bill");
    const { requireAccess } = await import("@/lib/auth/session");
    const from = await billFromOrder(await requireAccess(), r.id);
    expect(from?.lines[0]).toMatchObject({ toCome: 38, unit: "pcs", unitPer: 1, unitCost: 5.5 });
    await expect(PO.savePurchaseOrder(r.id, { supplierId, orderDate: today, expectedOn: null, termsDays: 30, orderId: null, lines: [{ ...line, id: poItemId, qty: 1 }] }, {})).rejects.toThrow(/on a bill already/);
    await PO.savePurchaseOrder(r.id, { supplierId, orderDate: today, expectedOn: null, termsDays: 30, orderId: null, lines: [{ ...line, id: poItemId, qty: 2 }] }, {});
    expect(await of()).toMatchObject({ leftOwn: 14 });
  });

  it("a unit that changed since is asked again, and an old paper keeps what it said", async () => {
    const line = { description: "Pen", ...inCartons, qty: 5, unitCost: 132, taxCode: "SR" };
    const base = { supplierId, orderDate: today, expectedOn: null, termsDays: 30, orderId: null };
    const r = await PO.savePurchaseOrder(null, { ...base, lines: [line] });
    const [saved] = (await PD.getPurchaseOrder(r.id))!.lines;
    await IA.saveItem({ id: pen, name: `${tag} Pen`, sku: `${tag}-PEN`, unit: "pcs", trackStock: true, salePrice: 10, purchasePrice: 6, barcode: P, units: [carton({ per: 12, barcode: C })] });
    await expect(invoice([{ ...inCartons, qty: 1 }])).rejects.toThrow(/One carton .* is 12 pcs now, not 24/);
    await PO.savePurchaseOrder(r.id, { ...base, lines: [{ ...line, id: saved.id, qty: 6 }] }, {});
    expect((await PD.getPurchaseOrder(r.id))!.lines[0]).toMatchObject({ qty: 6, unitPer: 24, leftOwn: 144 });
    await IA.saveItem({ id: pen, name: `${tag} Pen`, sku: `${tag}-PEN`, unit: "pcs", trackStock: true, salePrice: 10, purchasePrice: 6, barcode: P, units: [] });
    await expect(invoice([{ ...inCartons, unitPer: 12, qty: 1 }])).rejects.toThrow(/not sold by the carton any more/);
  });

  it("items come in from a file with a barcode and one bigger unit", async () => {
    const { checkRows } = await import("@/lib/import-center/check");
    const ctx = { book: { code: "AED", decimals: 2, vatFrom: "2018-01-01", tax: "AE_VAT", country: "AE" }, start: null, dates: "dmy", update: false, contacts: [], items: [{ id: 1, sku: "OLD", name: "Old", part: "", kind: "goods", trackStock: true, trackSerials: false, moved: false, codes: ["111"] }], categories: [], people: [], invoices: [], bills: [], accounts: [], saved: {}, fields: [] } as unknown as Parameters<typeof checkRows>[2];
    const row = (no: number, values: Record<string, string>) => ({ id: no, no, skipped: false, values });
    const r = checkRows(
      "items",
      [
        row(2, { name: "Water", unit: "bottle", barcode: "222", bigUnit: "carton", bigPer: "12", bigPrice: "9.50", bigBarcode: "333" }),
        row(3, { name: "Juice", barcode: "111" }),
        row(4, { name: "Milk", barcode: "333" }),
        row(5, { name: "Tea", bigUnit: "carton" }),
        row(6, { name: "Rice", barcode: "6.29E+12" }),
        row(7, { name: "Salt", bigPer: "10" }),
      ],
      ctx,
    ) as { state: string; out: unknown; problems: { text: string }[] }[];
    expect(r[0]).toMatchObject({ state: "ok", out: { barcode: "222", bigger: { name: "carton", per: 12, salePrice: 9.5, barcode: "333" } } });
    expect(r.slice(1).map((x) => x.problems[0]?.text)).toEqual([expect.stringMatching(/already on Old/), expect.stringMatching(/row 2 too/), expect.stringMatching(/how many/), expect.stringMatching(/Excel has shortened/), expect.stringMatching(/Name the bigger unit/)]);
  });

  it("leaves books the nightly checks agree with", async () => {
    await (await import("./helpers/books")).booksAgree(orgId);
  });
});
