import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { poState, purchaseOrderPaper } from "@/lib/purchase-orders";
import { FEATURES } from "@/modules";
import { newContact } from "./helpers/contacts";
import { adminQuery, createTestOrg, setTestAccess } from "./helpers/orgs";

let cookieValue: string | undefined;
const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
const pages = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async (m: Record<string, unknown>) => void sent.push(m), close: () => {} }) } }));
vi.mock("@/lib/pdf", () => ({ printPageToPdf: async (path: string) => (pages.push(path), Buffer.from("%PDF")), internalUrl: () => "" }));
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

const AED = { code: "AED", decimals: 2, vatFrom: "2018-01-01", tax: "AE_VAT", country: "AE" } as const;
const OMR = { code: "OMR", decimals: 3, vatFrom: null, tax: "OM_VAT", country: "OM" } as const;

describe("where a purchase order stands", () => {
  const o = { status: "open", expectedOn: "2026-12-10", billed: 0, left: 5 };
  it("waits, is part received, late, received, closed or cancelled", () => {
    expect(poState(o, "2026-12-10").key).toBe("waiting");
    expect(poState({ ...o, billed: 2, left: 3 }, "2026-12-09").key).toBe("part");
    expect(poState({ ...o, billed: 2, left: 3 }, "2026-12-11").key).toBe("late");
    expect(poState({ ...o, expectedOn: null }, "2027-12-11").key).toBe("waiting");
    expect(poState({ ...o, billed: 5, left: 0 }, "2026-12-11").key).toBe("billed");
    expect(poState({ ...o, status: "closed" }, "2026-12-11").key).toBe("closed");
    expect(poState({ ...o, status: "closed", left: 0 }, "2026-12-11").key).toBe("billed");
    expect(poState({ ...o, status: "cancelled", left: 0 }, "2026-12-11").key).toBe("cancelled");
  });

  it("prints VAT only for a company registered that day, and no prices for who may not see them", () => {
    const p = { number: "PO-1", orderDate: "2026-12-01", expectedOn: null, termsDays: 30, supplierRef: "", deliverTo: "", supplier: { name: "S", address: "", phone: "", trn: "" }, lines: [{ id: 1, description: "Cement", qty: 2, unitCost: 10, taxCode: "SR" }], vatPct: 5, subtotal: 20, vatAmount: 1, total: 21, notes: "Call first" };
    const d = purchaseOrderPaper(p, AED);
    expect(d).toMatchObject({ noVat: false, vatPerLine: true, showPrices: true, number: "PO-1" });
    expect(d.notes).toHaveLength(2);
    expect(purchaseOrderPaper(p, OMR)).toMatchObject({ noVat: true, vatPerLine: false });
    expect(purchaseOrderPaper(p, AED, false).showPrices).toBe(false);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("purchase orders (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/purchase-orders/actions");
  let B: typeof import("@/app/(app)/bills/actions");
  let E: typeof import("@/app/(app)/bills/correct-actions");
  let PD: typeof import("@/lib/purchase-orders-data");
  const tag = `ZZPO${Date.now()}`;
  const ALL = FEATURES.map((f) => f.key as string);
  const people: Record<string, number> = {};
  let orgId = 0, supplierId = 0, otherSupplier = 0, itemId = 0, today = "", n = 0;
  const day = (add: number) => new Date(Date.parse(`${today}T00:00:00Z`) + add * 86_400_000).toISOString().slice(0, 10);

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: who, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const order = (o: Partial<Parameters<typeof A.savePurchaseOrder>[1]> = {}) => ({
    supplierId,
    orderDate: today,
    expectedOn: day(7),
    termsDays: 30,
    orderId: null,
    lines: [
      { description: "Laptop", qty: 10, unitCost: 100, taxCode: "SR", itemId },
      { description: "Bag", qty: 4, unitCost: 25, taxCode: "SR" },
    ],
    ...o,
  });
  const get = async (id: number) => {
    const [r] = await PD.purchaseOrdersById([id]);
    const lines = await db.select().from(schema.purchaseOrderItems).where(D.eq(schema.purchaseOrderItems.purchaseOrderId, id)).orderBy(schema.purchaseOrderItems.position);
    return { ...r, lines };
  };
  const bill = (poId: number, lines: { poItemId: number; qty: number; description?: string; itemId?: number | null }[], o: object = {}) =>
    B.createBill({ supplierId, supplierRef: `S-${++n}`, billDate: today, termsDays: 30, category: "cogs", purchaseOrderId: poId, lines: lines.map((l) => ({ description: l.description ?? "Goods", unitCost: 100, taxCode: "SR", ...l })), ...o });
  const entries = async () => (await db.select({ n: D.sql<number>`count(*)::int` }).from(schema.journalEntries))[0].n;

  beforeAll(async () => {
    vi.stubEnv("PLATFORM_SMTP_HOST", "mail.test");
    vi.stubEnv("PLATFORM_MAIL_FROM", "Zidran <no-reply@mail.test>");
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/purchase-orders/actions");
    B = await import("@/app/(app)/bills/actions");
    E = await import("@/app/(app)/bills/correct-actions");
    PD = await import("@/lib/purchase-orders-data");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    for (const role of ["owner", "accountant", "sales", "store"] as const) {
      people[role] = (await db.insert(schema.users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x", role, sessionVersion: 1 }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[role], day: today });
    }
    await as("accountant");
    supplierId = await newContact({ name: `${tag} Supplier`, email: "sales@supplier.test" }, "supplier");
    otherSupplier = await newContact({ name: `${tag} Other` }, "supplier");
    itemId = (await db.insert(schema.items).values({ sku: `${tag}-1`, name: "Laptop", purchasePrice: 100 }).returning({ id: schema.items.id }))[0].id;
  });
  afterAll(() => {
    mockOrg.id = 0;
    vi.unstubAllEnvs();
  });

  it("makes an order with its own number, in the company's currency, and books nothing", async () => {
    const before = await entries();
    const r = await A.savePurchaseOrder(null, order());
    expect(r.number).toMatch(/^PO-\d{4}-0001$/);
    const p = await get(r.id);
    expect(p).toMatchObject({ subtotal: 1100, vatAmount: 55, total: 1155, billed: 0, left: 14, coming: 1100, status: "open" });
    const [row] = await db.select().from(schema.purchaseOrders).where(D.eq(schema.purchaseOrders.id, r.id));
    expect(row.currency).toBe("AED");
    expect(await entries()).toBe(before);
    expect((await PD.comingOfItem(itemId)).map((c) => [c.id, c.left])).toEqual([[r.id, 10]]);
    await A.cancelPurchaseOrder(r.id, "made for the test");
    expect(await PD.comingOfItem(itemId)).toEqual([]);
  });

  it("refuses what cannot be", async () => {
    await expect(A.savePurchaseOrder(null, order({ orderDate: day(1), expectedOn: null }))).rejects.toThrow(/future/);
    await expect(A.savePurchaseOrder(null, order({ expectedOn: day(-1) }))).rejects.toThrow(/before the day of the order/);
    await expect(A.savePurchaseOrder(null, order({ lines: [{ description: "Free", qty: 1, unitCost: 0 }] }))).rejects.toThrow(/price you agreed/);
    await expect(A.savePurchaseOrder(null, order({ supplierId: 999_999_999 }))).rejects.toThrow(/no longer exists/);
  });

  it("becomes a bill in parts, and a voided bill puts the goods back on the list", async () => {
    const { id, number } = await A.savePurchaseOrder(null, order());
    let p = await get(id);
    const [laptop, bag] = p.lines;
    const first = await bill(id, [{ poItemId: laptop.id, qty: 4, itemId }]);
    p = await get(id);
    expect(p).toMatchObject({ billed: 4, left: 10, coming: 700 });
    expect(poState(p, today).key).toBe("part");
    expect((await PD.getPurchaseOrder(id))!.bills.map((b) => b.number)).toEqual([first.number]);
    const BP = await import("@/lib/purchase-orders-bill");
    const access = (await (await import("@/lib/access/guard")).allowed("bills.make"))!;
    // the next bill starts with what is left
    expect((await BP.billFromOrder(access, id))!.lines.map((l) => [l.poItemId, l.toCome])).toEqual([[laptop.id, 6], [bag.id, 4]]);
    // the supplier sent two more than ordered: that is allowed while the line is open
    await bill(id, [{ poItemId: laptop.id, qty: 8, itemId }, { poItemId: bag.id, qty: 4 }]);
    p = await get(id);
    expect(p).toMatchObject({ billed: 16, left: 0, coming: 0 });
    expect(poState(p, day(30)).key).toBe("billed");
    // but the same delivery is not entered twice
    await expect(bill(id, [{ poItemId: bag.id, qty: 4 }])).rejects.toThrow(new RegExp(`${number} is billed in full already`));
    await B.voidBill(first.id, "entered by mistake");
    p = await get(id);
    expect(p).toMatchObject({ billed: 12, left: 2 });
  });

  it("keeps the link, the supplier and the quantities when a bill is corrected", async () => {
    const { id } = await A.savePurchaseOrder(null, order());
    const [laptop] = (await get(id)).lines;
    const b = await bill(id, [{ poItemId: laptop.id, qty: 10, itemId }]);
    const line = (await db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, b.id)))[0];
    expect(line.poItemId).toBe(laptop.id);
    const [row] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, b.id));
    const values = { supplierId, supplierRef: row.supplierRef, billDate: today, termsDays: 30, category: "cogs", lines: [{ id: line.id, description: "Laptop", qty: 7, unitCost: 100, taxCode: "SR", itemId }] };
    await E.editBill(b.id, values, { reason: "three were missing", version: 0 });
    expect(await get(id)).toMatchObject({ billed: 7, left: 7 });
    await expect(E.editBill(b.id, { ...values, supplierId: otherSupplier }, { reason: "wrong supplier", version: 1 })).rejects.toThrow(/supplier stays/);
  });

  it("changes while it is open, but never below what came", async () => {
    const { id } = await A.savePurchaseOrder(null, order());
    const was = await get(id);
    const [laptop, bag] = was.lines;
    const kept = { id: laptop.id, description: "Laptop", qty: 10, unitCost: 100, taxCode: "SR", itemId };
    await bill(id, [{ poItemId: laptop.id, qty: 4, itemId }]);
    await expect(A.savePurchaseOrder(id, order({ lines: [{ ...kept, qty: 3 }] }))).rejects.toThrow(/cannot be for less/);
    await expect(A.savePurchaseOrder(id, order({ lines: [{ id: bag.id, description: "Bag", qty: 4, unitCost: 25 }] }))).rejects.toThrow(/its line stays/);
    await expect(A.savePurchaseOrder(id, order({ lines: [{ ...kept, itemId: null }] }))).rejects.toThrow(/same item/);
    await expect(A.savePurchaseOrder(id, order({ supplierId: otherSupplier, lines: [kept] }))).rejects.toThrow(/supplier stays/);
    const [{ updatedAt }] = await db.select({ updatedAt: schema.purchaseOrders.updatedAt }).from(schema.purchaseOrders).where(D.eq(schema.purchaseOrders.id, id));
    await expect(A.savePurchaseOrder(id, order({ lines: [kept] }), { seen: "2020-01-01T00:00:00.000Z" })).rejects.toThrow(/Somebody changed/);
    await A.savePurchaseOrder(id, order({ lines: [{ ...kept, qty: 6, unitCost: 90 }, { description: "Mouse", qty: 2, unitCost: 5 }] }), { seen: updatedAt.toISOString() });
    const p = await get(id);
    expect(p.lines.map((l) => [l.description, l.qty])).toEqual([["Laptop", 6], ["Mouse", 2]]);
    expect(p.lines[0].id).toBe(laptop.id);
    expect(p).toMatchObject({ billed: 4, left: 4, coming: 190, total: 577.5 });
  });

  it("is cancelled only while nothing came; a part that will not come is closed, and can be opened again", async () => {
    const { id, number } = await A.savePurchaseOrder(null, order());
    const [laptop, bag] = (await get(id)).lines;
    await bill(id, [{ poItemId: laptop.id, qty: 4, itemId }]);
    await expect(A.cancelPurchaseOrder(id, "changed our mind")).rejects.toThrow(/Close it instead/);
    await A.closePurchaseOrder(id, "out of production");
    expect(poState(await get(id), day(30)).key).toBe("closed");
    expect((await get(id)).coming).toBe(0);
    await expect(bill(id, [{ poItemId: bag.id, qty: 4 }])).rejects.toThrow(new RegExp(`${number} is closed`));
    await expect(A.savePurchaseOrder(id, order())).rejects.toThrow(/Open it again first/);
    await A.reopenPurchaseOrder(id);
    await bill(id, [{ poItemId: laptop.id, qty: 6, itemId }, { poItemId: bag.id, qty: 4 }]);
    await expect(A.closePurchaseOrder(id, "nothing left")).rejects.toThrow(/nothing to close/);
  });

  it("takes only bills of its own supplier and lines of its own", async () => {
    const a = await A.savePurchaseOrder(null, order());
    const b = await A.savePurchaseOrder(null, order({ supplierId: otherSupplier }));
    const [la] = (await get(a.id)).lines;
    const [lb] = (await get(b.id)).lines;
    await expect(bill(b.id, [{ poItemId: lb.id, qty: 1 }])).rejects.toThrow(/another supplier/);
    await expect(bill(a.id, [{ poItemId: lb.id, qty: 1 }])).rejects.toThrow(/changed meanwhile/);
    // without its order a line keeps no link
    const r = await B.createBill({ supplierId, supplierRef: `S-${++n}`, billDate: today, termsDays: 0, category: "cogs", lines: [{ description: "Goods", qty: 1, unitCost: 100, taxCode: "SR", poItemId: la.id }] });
    expect((await db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, r.id)))[0].poItemId).toBeNull();
    for (const x of [a, b]) await A.cancelPurchaseOrder(x.id, "end of the test");
  });

  it("counts what is late in the menu, on the home and in the list", async () => {
    const { id } = await A.savePurchaseOrder(null, order({ orderDate: day(-10), expectedOn: day(-2) }));
    const access = (await (await import("@/lib/access/guard")).allowed("purchaseOrders.see"))!;
    const { menuBadges } = await import("@/lib/menu-badges");
    expect((await menuBadges(access)).poLate).toBe(1);
    const { homeNeeds } = await import("@/lib/home");
    expect((await homeNeeds(access)).find((x) => x.key === "poLate")).toMatchObject({ count: 1 });
    const l = { page: 1, size: 50, offset: 0, sort: "expected", dir: "asc" as const, q: "" };
    const late = await PD.purchaseOrderPage("late", l);
    expect(late.rows.map((r) => r.id)).toEqual([id]);
    expect(late.coming.late).toBe(1100);
    expect((await PD.purchaseOrderPage("all", { ...l, q: "nobody like this" })).rows).toEqual([]);
    const all = await PD.purchaseOrderPage("all", l);
    expect(all.counts.open + all.counts.done + all.counts.cancelled).toBe(all.counts.all);
  });

  it("goes to the supplier by email, with the paper", async () => {
    const { id, number } = await A.savePurchaseOrder(null, order());
    const X = await import("@/app/(app)/papers/actions");
    const opened = await X.openSend({ kind: "purchase-order", id });
    const f = (opened as { data: import("@/app/(app)/papers/actions").SendForm }).data;
    expect(f).toMatchObject({ number, email: "sales@supplier.test" });
    expect(f.messages[0].body).toContain(`our purchase order ${number}`);
    await X.sendPaper({ kind: "purchase-order", id }, { to: f.email, cc: "", subject: f.messages[0].subject, body: f.messages[0].body, attachPdf: true } as never);
    await vi.waitFor(() => expect(sent.length).toBe(1));
    expect(pages[0]).toBe(`/print/purchase-order/${id}`);
    await A.cancelPurchaseOrder(id, "end of the test");
    expect(await X.openSend({ kind: "purchase-order", id })).toMatchObject({ ok: false });
  });

  it("follows the roles: the store sees it without prices, sales does not see it", async () => {
    await as("store");
    const G = await import("@/lib/access/guard");
    const { seesCosts } = await import("@/lib/auth/session");
    const store = (await G.allowed("purchaseOrders.see"))!;
    expect(seesCosts(store)).toBe(false);
    const { canExportList } = await import("@/lib/list-exports");
    expect(canExportList("purchase-orders", store)).toBe(false);
    await expect(A.savePurchaseOrder(null, order())).rejects.toThrow(/may not make purchase orders/);
    await as("sales");
    expect(await G.allowed("purchaseOrders.see")).toBeNull();
    await as("accountant");
  });

  it("exports the ticked rows, and only its own company's", async () => {
    const { id } = await A.savePurchaseOrder(null, order());
    const { listReport } = await import("@/lib/list-exports");
    const access = (await (await import("@/lib/access/guard")).allowed("purchaseOrders.export"))!;
    const v = (await import("@/lib/auth/visibility")).viewerOf(access);
    expect((await listReport("purchase-orders", [id], v)).tables[0].rows).toHaveLength(1);
    const other = (await createTestOrg({ name: `${tag} other` }))[0].id;
    mockOrg.id = other;
    expect(await PD.purchaseOrdersById([id])).toEqual([]);
    mockOrg.id = orgId;
    expect((await adminQuery<{ n: number }>("SELECT count(*)::int AS n FROM purchase_orders WHERE organization_id = $1", [other]))[0].n).toBe(0);
    await A.cancelPurchaseOrder(id, "end of the test");
  });

  it("cannot be switched off while goods are still to come, and off it leaves no trace", async () => {
    const { openWork } = await import("@/lib/access/open-work");
    const { id, number } = await A.savePurchaseOrder(null, order());
    expect((await openWork("po"))!.why).toMatch(/still waiting for goods/);
    const [line] = (await get(id)).lines;
    await setTestAccess(orgId, { features: ALL.filter((k) => k !== "po") });
    const G = await import("@/lib/access/guard");
    expect(await G.allowed("purchaseOrders.see")).toBeNull();
    await expect(A.savePurchaseOrder(null, order())).rejects.toThrow(/Purchase orders is off/);
    await expect(bill(id, [{ poItemId: line.id, qty: 1 }])).rejects.toThrow(/Purchase orders is off/);
    await setTestAccess(orgId, { features: ALL });
    expect(number).toMatch(/^PO-/);
  });
});
