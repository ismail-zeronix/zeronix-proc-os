import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { blankDoc, blankLine, checks, duplicate, sums, type DocRules } from "@/components/doc-editor/state";
import { draftPoDoc } from "@/lib/draft-doc";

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

const rules: DocRules = { itemsOnly: false, ourTrn: "100000000000003", stockStart: null, targetMargin: 15 };
const facts = { bank: null, number: null, createdAt: null, preparedBy: "Me", authors: [] };

describe("a purchase order in the editor", () => {
  it("needs a supplier, a date and a priced line, but no supplier invoice number", () => {
    const empty = blankDoc("po", { date: "2026-12-17" });
    expect(checks(empty, rules).why).toBe("Pick the supplier");
    const s = blankDoc("po", { supplierId: "4", date: "2026-12-17", lines: [blankLine(1, { name: "Laptop", qty: "2", price: "1000" })] });
    expect(checks(s, rules).why).toBeNull();
    expect(checks({ ...s, date: "" }, rules).why).toBe("Pick the order date");
    expect(checks({ ...s, expectedOn: "2026-12-01" }, rules).why).toBe("Delivery is expected before the order date");
  });

  it("adds up like a bill, VAT per line, with no round-off or typed VAT", () => {
    const s = blankDoc("po", { supplierId: "4", date: "2026-12-17", roundOff: "0.5", vatOverride: "1", lines: [blankLine(1, { name: "Laptop", qty: "2", price: "1000" }), blankLine(2, { name: "Bag", qty: "1", price: "100", taxCode: "ZR" })] });
    expect(sums(s).tax).toMatchObject({ subtotal: 2100, vat: 100, total: 2200 });
  });

  it("prints to the supplier, delivered to us, and a copy starts fresh", () => {
    const s = blankDoc("po", { supplierId: "4", date: "2026-12-17", expectedOn: "2026-12-20", supplierNote: "Deliver before noon", lines: [blankLine(1, { name: "Laptop", qty: "2", price: "1000" })] });
    const d = draftPoDoc(s, { ...facts, number: "ZPO-2026-0001" }, { supplier: { name: "Acme Trading", address: "Deira, Dubai", trn: "100200300400500" }, ourAddress: "Our office, Dubai" });
    expect(d).toMatchObject({ title: "PURCHASE ORDER", partyLabel: "Supplier", number: "ZPO-2026-0001", total: 2100, shipTo: { label: "Deliver to", lines: ["Our office, Dubai"] } });
    expect(d.to).toMatchObject({ name: "Acme Trading", trn: "100200300400500" });
    expect(d.meta).toContainEqual(["Delivery by", "20 Dec 2026"]);
    expect(d.notes).toEqual(["Deliver before noon", "Please quote ZPO-2026-0001 on your delivery note and tax invoice."]);
    expect(draftPoDoc({ ...s, deliveryAddress: "Site 4, JAFZA" }, facts, { supplier: null, ourAddress: "Our office" }).shipTo!.lines).toEqual(["Site 4, JAFZA"]);
    const copy = duplicate({ ...s, po: { id: 1, number: "ZPO-2026-0001" } });
    expect([copy.expectedOn, copy.po, copy.supplierId]).toEqual(["", null, "4"]);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("purchase orders (needs the test database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let pool: typeof import("@/db").pool;
  let D: typeof import("drizzle-orm");
  let PO: typeof import("@/app/(app)/accounts/po-actions");
  let P: typeof import("@/app/(app)/accounts/purchase-actions");
  let L: typeof import("@/lib/purchase-orders");
  let S: typeof import("@/lib/auth/session");
  let accountant = 0, seller = 0, other = 0, supplierId = 0, supplier2 = 0;
  let userIds: number[] = [];
  let today = "";
  const tag = `ZZPO${Date.now()}`;

  const as = async (id: number) => {
    cookieValue = await new SignJWT({ name: `${tag}-${id}`, email: `${tag}-${id}@example.test`, role: "sales" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(id))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const input = (extra: Partial<import("@/app/(app)/accounts/po-actions").PoInput> = {}) => ({ supplierId, poDate: today, termsDays: 30, lines: [{ description: "Laptops", qty: 2, unitCost: 1000 }], ...extra });
  const row = async (id: number) => (await db.select().from(schema.purchaseOrders).where(D.eq(schema.purchaseOrders.id, id)))[0];
  const bill = (poId: number, ref: string, extra: Partial<import("@/app/(app)/accounts/purchase-actions").BillInput> = {}) =>
    P.createBill({ supplierId, supplierRef: ref, billDate: today, termsDays: 30, category: "cogs", lines: [{ description: "Laptops", qty: 2, unitCost: 1000 }], vatPct: 5, purchaseOrderId: poId, ...extra });

  beforeAll(async () => {
    ({ db, schema, pool } = await import("@/db"));
    D = await import("drizzle-orm");
    PO = await import("@/app/(app)/accounts/po-actions");
    P = await import("@/app/(app)/accounts/purchase-actions");
    L = await import("@/lib/purchase-orders");
    S = await import("@/lib/auth/session");
    today = (await import("@/lib/dates")).dubaiToday();
    const mk = async (name: string, apps: string[]) =>
      (await db.insert(schema.users).values({ name: `${tag}-${name}`, email: `${tag}-${name}@example.test`, passwordHash: "x", role: "sales", apps }).returning({ id: schema.users.id }))[0].id;
    accountant = await mk("accountant", ["accounts"]);
    seller = await mk("seller", ["crm", "sales"]);
    other = await mk("other", ["crm", "sales"]);
    userIds = [accountant, seller, other];
    await db.insert(schema.attendancePunches).values(userIds.map((userId) => ({ userId, day: today })));
    [supplierId, supplier2] = (await db.insert(schema.suppliers).values([{ name: `${tag} Distribution`, termsDays: 30 }, { name: `${tag} Other`, termsDays: 0 }]).returning({ id: schema.suppliers.id })).map((r) => r.id);
  });

  afterAll(async () => {
    const { inArray, like } = D;
    const sups = [supplierId, supplier2].filter(Boolean);
    if (sups.length) {
      await db.delete(schema.purchaseOrders).where(inArray(schema.purchaseOrders.supplierId, sups));
      const ids = (await db.select({ id: schema.bills.id }).from(schema.bills).where(inArray(schema.bills.supplierId, sups))).map((b) => b.id);
      if (ids.length) await db.delete(schema.bills).where(inArray(schema.bills.id, ids));
    }
    await db.delete(schema.suppliers).where(like(schema.suppliers.name, `${tag}%`));
    await db.delete(schema.attendancePunches).where(inArray(schema.attendancePunches.userId, userIds));
    await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await pool.end();
  });

  it("is made by a salesperson, numbered ZPO, with VAT, and posts nothing", async () => {
    await as(seller);
    const r = await PO.createPurchaseOrder(input());
    expect(r.number).toMatch(new RegExp(`^ZPO-${today.slice(0, 4)}-\\d{4,}$`));
    expect(await row(r.id)).toMatchObject({ status: "open", subtotal: 2000, vatAmount: 100, total: 2100, createdBy: seller, billId: null });
    const posted = await db.select({ id: schema.journalEntries.id }).from(schema.journalEntries).where(D.and(D.eq(schema.journalEntries.sourceType, "purchase_order"), D.eq(schema.journalEntries.sourceId, r.id)));
    expect(posted).toHaveLength(0);
    await expect(PO.createPurchaseOrder(input({ expectedOn: "2000-01-01" }))).rejects.toThrow(/expected before/);
    await expect(PO.createPurchaseOrder(input({ lines: [{ description: "Free", qty: 1, unitCost: 0 }] }))).rejects.toThrow(/above zero/);
  });

  it("is changed and cancelled only by its maker or the accounts team, and seen only by them", async () => {
    await as(seller);
    const r = await PO.createPurchaseOrder(input());
    await as(other);
    await expect(PO.updatePurchaseOrder(r.id, { ...input(), reason: "Mine now" })).rejects.toThrow(/Only whoever made/);
    await expect(PO.cancelPurchaseOrder(r.id, "Not needed")).rejects.toThrow(/Only whoever made/);
    expect((await L.poRows((await S.loadAccess())!)).some((x) => x.id === r.id)).toBe(false);
    await as(accountant);
    expect((await L.poRows((await S.loadAccess())!)).some((x) => x.id === r.id)).toBe(true);
    await as(seller);
    await PO.updatePurchaseOrder(r.id, { ...input({ lines: [{ description: "Laptops", qty: 3, unitCost: 1000 }] }), reason: "Customer wants 3" });
    expect(await row(r.id)).toMatchObject({ subtotal: 3000, total: 3150 });
    const revs = await db.select().from(schema.documentRevisions).where(D.and(D.eq(schema.documentRevisions.docType, "purchase_order"), D.eq(schema.documentRevisions.docId, r.id)));
    expect(revs.map((x) => x.reason)).toEqual(["Customer wants 3"]);
    await PO.cancelPurchaseOrder(r.id, "Bought elsewhere");
    expect(await row(r.id)).toMatchObject({ status: "cancelled", cancelReason: "Bought elsewhere" });
    await expect(PO.updatePurchaseOrder(r.id, { ...input(), reason: "Again" })).rejects.toThrow(/cancelled/);
  });

  it("becomes a bill once the goods come: received, then open again when that bill is voided", async () => {
    await as(seller);
    const r = await PO.createPurchaseOrder(input());
    // a salesperson cannot enter the bill
    await expect(bill(r.id, `${tag}-A`)).rejects.toThrow(/accounts team/);
    await as(accountant);
    await expect(bill(r.id, `${tag}-B`, { supplierId: supplier2 })).rejects.toThrow(/another supplier/);
    const b = await bill(r.id, `${tag}-C`);
    expect(await row(r.id)).toMatchObject({ status: "received", billId: b.id });
    expect(await L.poOfBill(b.id)).toMatchObject({ id: r.id, number: r.number });
    await expect(bill(r.id, `${tag}-D`)).rejects.toThrow(/already received/);
    await expect(PO.cancelPurchaseOrder(r.id, "Too late")).rejects.toThrow(/received/);
    await P.voidBill(b.id, "Wrong supplier invoice");
    expect(await row(r.id)).toMatchObject({ status: "open", billId: null });
    const again = await bill(r.id, `${tag}-E`);
    expect(await row(r.id)).toMatchObject({ status: "received", billId: again.id });
  });
});
