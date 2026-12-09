import "dotenv/config";
import { SignJWT } from "jose";
import { billStage, blankDoc, checks, restStage, stageAmount, stageName, startBilling, type Billing } from "@/components/doc-editor/state";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));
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
vi.mock("@/lib/org", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/org")>();
  return { ...real, currentOrgId: async () => mockOrg.id || real.DEFAULT_ORG_ID };
});

const billing: Billing = { dealId: 1, title: "CCTV", agreed: 10000, invoiced: 0, quote: { id: 5, number: "ZQ-2026-0020", vatPct: 5, started: false, lines: [{ description: "Cameras", qty: 1, unitPrice: 10000 }] }, order: null } as Billing;

describe("invoicing a project in parts: the form", () => {
  it("works out the part and names it, and the last share takes exactly what is left", () => {
    expect([stageAmount(billing, { by: "pct", value: "50" }), stageName(billing, { by: "pct", value: "50" })]).toEqual([5000, "50% advance, quotation ZQ-2026-0020"]);
    const last = { ...billing, agreed: 100.01, invoiced: 66.68 };
    expect(stageAmount(last, { by: "pct", value: "33.33" })).toBe(33.33);
    expect(stageName({ ...billing, invoiced: 5000 }, { by: "pct", value: "40" })).toMatch(/^40% progress payment/);
    expect(stageName({ ...billing, invoiced: 9000 }, { by: "pct", value: "10" })).toMatch(/^10% final payment/);
    expect(restStage({ agreed: 10000, invoiced: 9000 })).toEqual({ by: "pct", value: "10" });
    expect(restStage({ agreed: 10000, invoiced: 3333.33 })).toEqual({ by: "amount", value: "6666.67" });
  });

  it("starts with the whole quote, then with what is left, and never beside an open order", () => {
    const s = blankDoc("invoice", { kind: "project" });
    expect(startBilling(s, billing)).toMatchObject({ stage: null, quote: { id: 5 } });
    const rest = startBilling(s, { ...billing, invoiced: 5000, quote: { ...billing.quote!, started: true } });
    expect([rest.stage, rest.lines.length, rest.lines[0].price]).toEqual([{ by: "pct", value: "50" }, 1, "5000"]);
    expect(startBilling(s, { ...billing, order: { id: 1, number: "ZSO-1" } })).toBe(s);
  });

  it("keeps a line text typed by hand, and warns above what was agreed", () => {
    const b = { ...billing, invoiced: 6000 };
    let s = billStage(blankDoc("invoice", { kind: "project", date: "2026-12-08", company: { id: 1, name: "C" }, address: "Dubai" }), b, { by: "pct", value: "50" });
    expect(checks(s, { itemsOnly: false, ourTrn: "100000000000003", stockStart: null, targetMargin: 15, billing: b }).list.map((x) => x.text).join()).toMatch(/1,000.00 more than agreed/);
    s = { ...s, lines: [{ ...s.lines[0], name: "Second payment" }] };
    expect(billStage(s, b, { by: "pct", value: "20" }).lines[0]).toMatchObject({ name: "Second payment", price: "2000" });
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("a project from BOQ to the last invoice (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/accounts/actions");
  let P: typeof import("@/app/(app)/accounts/purchase-actions");
  let PA: typeof import("@/app/(app)/accounts/project-actions");
  let IA: typeof import("@/app/(app)/sales/items/item-actions");
  let Q: typeof import("@/app/(app)/sales/quote-actions");
  let B: typeof import("@/app/(app)/projects/boq-actions");
  let S: typeof import("@/app/(app)/accounts/stock-actions");
  let PM: typeof import("@/lib/project-money");
  const tag = `ZZST${Date.now()}`;
  const typeKey = `zs_${Date.now()}`;
  let orgId = 0, user = 0, companyId = 0, supplierId = 0, today = "", n = 0;
  let saved: { key: string; value: string }[] = [];
  const SETTING_KEYS = ["invoice_prefix", "invoice_next_number", "invoice_digits", "quote_trn"];

  const balance = async (key: string, dealId?: number) =>
    Number((await db.execute<{ b: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key} ${dealId ? D.sql`AND l.deal_id = ${dealId}` : D.sql``}`)).rows[0].b);
  const item = async (id: number) => (await db.select().from(schema.items).where(D.eq(schema.items.id, id)))[0];
  const bill = (category: string, lines: { description: string; qty: number; unitCost: number; itemId?: number }[], projectDealId?: number) =>
    P.createBill({ supplierId, supplierRef: `${tag}-${++n}`, billDate: today, termsDays: 30, category, projectDealId, lines, vatPct: 5 });
  const part = (dealId: number, quoteId: number | null, unitPrice: number, stage = true) =>
    A.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, kind: "project", dealId, quoteId, stage, lines: [{ description: "Part", qty: 1, unitPrice, lineKind: "service" }] });
  const money = async (dealId: number) => (await PM.projectMoney(dealId))[0];

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/accounts/actions");
    P = await import("@/app/(app)/accounts/purchase-actions");
    PA = await import("@/app/(app)/accounts/project-actions");
    IA = await import("@/app/(app)/sales/items/item-actions");
    Q = await import("@/app/(app)/sales/quote-actions");
    B = await import("@/app/(app)/projects/boq-actions");
    S = await import("@/app/(app)/accounts/stock-actions");
    PM = await import("@/lib/project-money");
    today = (await import("@/lib/dates")).dubaiToday();
    orgId = (await db.insert(schema.organizations).values({ name: tag, businessType: "trader" }).returning({ id: schema.organizations.id }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    await db.update(schema.accountingSettings).set({ cutoverDate: today, stockStart: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    mockOrg.id = orgId;
    user = (await db.insert(schema.users).values({ name: tag, email: `${tag}@example.test`, passwordHash: "x", role: "admin", apps: ["accounts", "inventory", "sales", "crm", "projects"], isAccountant: true }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: user, day: today });
    await db.insert(schema.projectTypes).values({ key: typeKey, label: `${tag} CCTV` });
    supplierId = (await db.insert(schema.suppliers).values({ organizationId: orgId, name: `${tag} Supplier`, termsDays: 30 }).returning({ id: schema.suppliers.id }))[0].id;
    companyId = (await db.insert(schema.companies).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer`, emirate: "Dubai" }).returning({ id: schema.companies.id }))[0].id;
    saved = await db.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    for (const [key, value] of [["invoice_prefix", `${tag}-`], ["invoice_next_number", "1"], ["invoice_digits", "3"], ["quote_trn", "100000000000003"]] as const)
      await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
    cookieValue = await new SignJWT({ name: tag, email: `${tag}@example.test`, role: "admin", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(user)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  });

  afterAll(async () => {
    mockOrg.id = 0;
    await db.delete(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    if (saved.length) await db.insert(schema.settings).values(saved);
  });

  it("BOQ, quote, 50% + 40% + 10%, goods, subcontractor, expense and office stock: one profit everywhere", async () => {
    const camera = (await IA.saveItem({ name: `${tag} Camera`, trackStock: true })).id;
    const cable = (await IA.saveItem({ name: `${tag} Cable`, trackStock: true })).id;
    await bill("cogs", [{ description: "Cable", qty: 100, unitCost: 2, itemId: cable }, { description: "Camera", qty: 1, unitCost: 500, itemId: camera }]);
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} CCTV`, typeKey });
    const [pr] = await db.select().from(schema.projects).where(D.eq(schema.projects.dealId, p.dealId));
    const line = (description: string, lineType: string, qty: number, costAed: number, unitPriceAed: number, optional = false) => B.addBoqLine(pr.id, { section: "Work", description, lineType, unit: "", qty, costAed, unitPriceAed, optional });
    await line("Cameras", "material", 4, 500, 1000);
    await line("Cable", "material", 12.5, 2, 4);
    await line("Subcontractor", "service", 1, 1000, 2000);
    await line("Our team", "labour", 2, 300, 1975);
    await line("Extra camera", "material", 1, 500, 1000, true);
    expect(await PM.projectBudget(p.dealId)).toEqual({ lines: 4, price: 10000, materials: 2025, services: 1000, labour: 600 });
    const quote = await Q.createQuote(p.dealId);
    expect((await PM.projectBilling(p.dealId, quote.id))!).toMatchObject({ agreed: 10000, invoiced: 0, order: null, quote: { id: quote.id, started: false } });

    // goods for the project: never in general stock, waiting for its first invoice
    const stock0 = await balance("inventory_items");
    await bill("cogs", [{ description: "Camera", qty: 4, unitCost: 480, itemId: camera }], p.dealId);
    expect((await item(camera)).onHand).toBe(1);
    expect(await balance("inventory_items")).toBe(stock0);
    expect((await money(p.dealId)).books).toMatchObject({ materials: 0, waiting: 1920, profit: 0 });

    await part(p.dealId, quote.id, 5000);
    expect((await money(p.dealId)).books).toMatchObject({ sales: 5000, materials: 1920, waiting: 0, profit: 3080 });
    // the quote is started: a second whole invoice is refused, the next part is not
    await expect(part(p.dealId, quote.id, 5000, false)).rejects.toThrow(/Part of this quote is already invoiced/);
    await part(p.dealId, quote.id, 4000);
    await bill("cogs", [{ description: "Brackets", qty: 4, unitCost: 10 }], p.dealId);
    await bill("services", [{ description: "Cable pulling", qty: 1, unitCost: 900 }], p.dealId);
    await P.createExpense({ paidOn: today, category: "transport", paidTo: "Taxi", description: "Site visits", amount: 150, method: "cash", projectDealId: p.dealId });
    const used = await S.saveAdjustment({ date: today, kind: "project", projectDealId: p.dealId, reason: "Cable for the site", lines: [{ itemId: cable, qty: 20, unitCost: null, serials: [] }] });
    expect((await item(cable)).onHand).toBe(80);
    expect(await balance("inventory_items")).toBe(stock0 - 40);
    await part(p.dealId, quote.id, 1000);

    const m = await money(p.dealId);
    expect(m).toMatchObject({ contract: 10000, invoiced: 10000, profit: 6950 });
    expect(m.books).toEqual({ sales: 10000, materials: 2000, services: 900, other: 150, profit: 6950, waiting: 0 });
    expect([await balance("sales_services", p.dealId), await balance("sales_products", p.dealId), await balance("project_costs", p.dealId)]).toEqual([-10000, 0, 940]);
    const { runCentreReport } = await import("@/lib/report-run");
    const { parseReportParams } = await import("@/lib/report-centre");
    const report = JSON.stringify((await runCentreReport(parseReportParams((k) => (({ r: "project-profit", from: today, to: today }) as Record<string, string>)[k], today))).tables[0].rows);
    expect(report).toContain(p.number);
    expect(report).toContain("6950");

    // voided: back on the shelf, off the project
    await S.voidAdjustment(used.id, "Wrong project");
    expect((await item(cable)).onHand).toBe(100);
    expect((await money(p.dealId)).profit).toBe(6990);
  });

  it("a cancelled part leaves the goods' cost with the project's other invoice", async () => {
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Network`, typeKey, valueAed: 2000 });
    await bill("cogs", [{ description: "Switch", qty: 1, unitCost: 700 }], p.dealId);
    const a = await part(p.dealId, null, 1000);
    const b = await part(p.dealId, null, 1000);
    await A.cancelInvoice(a.id, "Wrong amount", { goodsBack: true });
    expect((await money(p.dealId)).books).toMatchObject({ sales: 1000, materials: 700, waiting: 0, profit: 300 });
    await A.cancelInvoice(b.id, "Job stopped", { goodsBack: true });
    expect((await money(p.dealId)).books).toMatchObject({ sales: 0, materials: 0, waiting: 700, profit: 0 });
  });

  it("a goods bill moved off an invoiced project takes its cost with it, into stock, and back again", async () => {
    const tv = (await IA.saveItem({ name: `${tag} TV`, trackStock: true })).id;
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Meeting room`, typeKey, valueAed: 2000 });
    const b = await bill("cogs", [{ description: "TV", qty: 1, unitCost: 900, itemId: tv }], p.dealId);
    await part(p.dealId, null, 2000);
    const at = async () => [(await money(p.dealId)).profit, (await item(tv)).onHand, (await item(tv)).stockValue];
    expect(await at()).toEqual([1100, 0, 0]);
    const stock0 = await balance("inventory_items");
    for (let i = 0; i < 2; i++) {
      await P.moveBillSale(b.id, { reason: "For the office" });
      expect(await at()).toEqual([2000, 1, 900]);
      expect(await balance("inventory_items")).toBe(stock0 + 900);
      expect((await P.moveBillSale(b.id, { projectDealId: p.dealId, reason: "For the project" })).warning).toBeNull();
      expect(await at()).toEqual([1100, 0, 0]);
      expect(await balance("inventory_items")).toBe(stock0);
    }
  });

  it("no parts for a product sale, or while the project has an open sales order", async () => {
    await expect(A.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, stage: true, lines: [{ description: "X", qty: 1, unitPrice: 10 }] })).rejects.toThrow(/Only a project/);
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Ordered`, typeKey, valueAed: 500 });
    const [pr] = await db.select().from(schema.projects).where(D.eq(schema.projects.dealId, p.dealId));
    await B.addBoqLine(pr.id, { section: "Work", description: "Job", lineType: "lump_sum", unit: "", qty: 1, costAed: 100, unitPriceAed: 500, optional: false });
    const q = await Q.createQuote(p.dealId);
    const O = await import("@/app/(app)/sales/order-actions");
    await Q.setQuoteStatus(q.id, "sent");
    await O.convertQuoteToOrder(q.id, { termsDays: 0 });
    await expect(part(p.dealId, null, 250)).rejects.toThrow(/has sales order/);
    expect((await PM.projectBilling(p.dealId))!.order).toBeTruthy();
  });

  it("finds invoiced items that are still in office stock, until they are charged to the project", async () => {
    const reader = (await IA.saveItem({ name: `${tag} Reader`, trackStock: true })).id;
    await bill("cogs", [{ description: "Reader", qty: 3, unitCost: 100, itemId: reader }]);
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Biometric`, typeKey });
    await A.createInvoice({ companyId, issueDate: today, termsDays: 0, customerAddress: "Dubai", vatPct: 5, kind: "project", dealId: p.dealId, lines: [{ description: "Reader", qty: 2, unitPrice: 300, lineKind: "product", itemId: reader }] });
    expect((await item(reader)).onHand).toBe(3);
    expect(await PM.projectShelfItems(p.dealId)).toEqual([{ dealId: p.dealId, number: p.number, itemId: reader, name: `${tag} Reader`, qty: 2 }]);
    await S.saveAdjustment({ date: today, kind: "project", projectDealId: p.dealId, reason: "Fitted on site", lines: [{ itemId: reader, qty: 2, unitCost: null, serials: [] }] });
    expect(await PM.projectShelfItems(p.dealId)).toEqual([]);
    expect((await money(p.dealId)).profit).toBe(400);
    await expect(S.saveAdjustment({ date: today, kind: "project", reason: "No project", lines: [{ itemId: reader, qty: 1, unitCost: null, serials: [] }] })).rejects.toThrow(/Pick the project/);
  });
});
