import "dotenv/config";
import { SignJWT } from "jose";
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

describe("invoice lines under 'from Items only'", () => {
  it("refuses a typed product line, and makes every project line a service", async () => {
    const { invoiceLinesRule } = await import("@/lib/items-check");
    const typed = [{ description: "Laptop", lineKind: "product" as const, itemId: null }];
    expect(() => invoiceLinesRule(typed, { itemsOnly: true, project: false })).toThrow(/pick it from Items/);
    expect(invoiceLinesRule(typed, { itemsOnly: false, project: false })[0].lineKind).toBe("product");
    expect(invoiceLinesRule(typed, { itemsOnly: true, project: true })[0].lineKind).toBe("service");
    expect(invoiceLinesRule([{ description: "Camera", lineKind: "product" as const, itemId: 7 }], { itemsOnly: true, project: true })[0]).toMatchObject({ lineKind: "service", itemId: 7 });
    expect(invoiceLinesRule([{ description: "Laptop", lineKind: "product" as const, itemId: 7 }], { itemsOnly: true, project: false })[0].itemId).toBe(7);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("product and project invoices, deals, and project costs (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/accounts/actions");
  let P: typeof import("@/app/(app)/accounts/purchase-actions");
  let PA: typeof import("@/app/(app)/accounts/project-actions");
  let IA: typeof import("@/app/(app)/sales/items/item-actions");
  let PM: typeof import("@/lib/project-money");
  let ID: typeof import("@/lib/invoice-deal");
  const tag = `ZZPJ${Date.now()}`;
  const typeKey = `zz_${Date.now()}`;
  let orgId = 0, user = 0, companyId = 0, otherCompany = 0, supplierId = 0, today = "";
  let saved: { key: string; value: string }[] = [];
  const SETTING_KEYS = ["invoice_prefix", "invoice_next_number", "invoice_digits", "quote_trn"];

  const balance = async (key: string, dealId?: number) =>
    Number(
      (
        await db.execute<{ b: number }>(
          D.sql`SELECT coalesce(sum(l.credit - l.debit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key} ${dealId ? D.sql`AND l.deal_id = ${dealId}` : D.sql``}`,
        )
      ).rows[0].b,
    );
  const base = { issueDate: "", termsDays: 0, customerAddress: "Dubai", vatPct: 5 };
  const setRule = (v: Partial<{ invoiceItemsOnly: boolean; negativeStock: "allow" | "block" }>) => db.update(schema.accountingSettings).set(v).where(D.eq(schema.accountingSettings.organizationId, orgId));

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/accounts/actions");
    P = await import("@/app/(app)/accounts/purchase-actions");
    PA = await import("@/app/(app)/accounts/project-actions");
    IA = await import("@/app/(app)/sales/items/item-actions");
    PM = await import("@/lib/project-money");
    ID = await import("@/lib/invoice-deal");
    const S = await import("@/lib/ledger/setup");
    today = (await import("@/lib/dates")).dubaiToday();
    base.issueDate = today;
    orgId = (await db.insert(schema.organizations).values({ name: tag, businessType: "trader" }).returning({ id: schema.organizations.id }))[0].id;
    await S.ledgerReady(orgId);
    await db.update(schema.accountingSettings).set({ cutoverDate: today }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    mockOrg.id = orgId;
    user = (await db.insert(schema.users).values({ name: tag, email: `${tag}@example.test`, passwordHash: "x", role: "sales", apps: ["accounts", "sales", "crm"], isAccountant: true }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId: user, day: today });
    await db.insert(schema.projectTypes).values({ key: typeKey, label: `${tag} CCTV` });
    supplierId = (await db.insert(schema.suppliers).values({ organizationId: orgId, name: `${tag} Supplier`, termsDays: 30 }).returning({ id: schema.suppliers.id }))[0].id;
    companyId = (await db.insert(schema.companies).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer`, emirate: "Dubai" }).returning({ id: schema.companies.id }))[0].id;
    otherCompany = (await db.insert(schema.companies).values({ name: `${tag} Other`, nameNorm: `${tag.toLowerCase()} other`, emirate: "Dubai" }).returning({ id: schema.companies.id }))[0].id;
    saved = await db.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    for (const [key, value] of [["invoice_prefix", `${tag}-`], ["invoice_next_number", "1"], ["invoice_digits", "3"], ["quote_trn", "100000000000003"]] as const)
      await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
    cookieValue = await new SignJWT({ name: tag, email: `${tag}@example.test`, role: "sales", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(user)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  });

  afterAll(async () => {
    mockOrg.id = 0;
    await db.delete(schema.settings).where(D.inArray(schema.settings.key, SETTING_KEYS));
    if (saved.length) await db.insert(schema.settings).values(saved);
  });

  it("an invoice against a product deal carries the deal and wins it; one without a deal still saves", async () => {
    const [deal] = await db.insert(schema.deals).values({ title: `${tag} Laptops`, companyId, stage: "quoted", kind: "product", ownerId: user }).returning({ id: schema.deals.id });
    await db.insert(schema.dealAssignees).values({ dealId: deal.id, userId: user, position: 0 });
    const inv = await A.createInvoice({ ...base, companyId, dealId: deal.id, lines: [{ description: "Laptop", qty: 2, unitPrice: 1000, lineKind: "product" }] });
    const [row] = await db.select().from(schema.invoices).where(D.eq(schema.invoices.id, inv.id));
    expect(row.dealId).toBe(deal.id);
    const [d] = await db.select().from(schema.deals).where(D.eq(schema.deals.id, deal.id));
    expect(d.stage).toBe("won");
    const notes = await db.select().from(schema.activities).where(D.eq(schema.activities.dealId, deal.id));
    expect(notes.some((n) => n.type === "stage" && n.body.includes(inv.number))).toBe(true);
    expect(await balance("sales_products", deal.id)).toBe(2000);
    const plain = await A.createInvoice({ ...base, companyId, lines: [{ description: "Mouse", qty: 1, unitPrice: 50, lineKind: "product" }] });
    expect((await db.select().from(schema.invoices).where(D.eq(schema.invoices.id, plain.id)))[0].dealId).toBeNull();
  });

  it("refuses a deal of another customer, a project invoice with no project, and a product sale against a project", async () => {
    const [deal] = await db.insert(schema.deals).values({ title: `${tag} Other deal`, companyId: otherCompany, stage: "new", kind: "product", ownerId: user }).returning({ id: schema.deals.id });
    await expect(A.createInvoice({ ...base, companyId, dealId: deal.id, lines: [{ description: "X", qty: 1, unitPrice: 10, lineKind: "product" }] })).rejects.toThrow(/another customer/);
    await expect(A.createInvoice({ ...base, companyId, kind: "project", lines: [{ description: "X", qty: 1, unitPrice: 10, lineKind: "service" }] })).rejects.toThrow(/Pick the project/);
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Small job`, typeKey });
    await expect(A.createInvoice({ ...base, companyId, kind: "product", dealId: p.dealId, lines: [{ description: "X", qty: 1, unitPrice: 10, lineKind: "product" }] })).rejects.toThrow(/is a project/);
  });

  it("with lines from Items only: a typed product line is refused, a project's lines are all services in Sales – services", async () => {
    await setRule({ invoiceItemsOnly: true });
    try {
      await expect(A.createInvoice({ ...base, companyId, lines: [{ description: "Typed laptop", qty: 1, unitPrice: 900, lineKind: "product" }] })).rejects.toThrow(/pick it from Items/);
      const camera = (await IA.saveItem({ name: `${tag} Camera`, salePrice: 300 })).id;
      const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} CCTV shop`, typeKey, valueAed: 5000 });
      expect(p.number).toMatch(/^ZPJ-/);
      const inv = await A.createInvoice({
        ...base,
        companyId,
        kind: "project",
        dealId: p.dealId,
        lines: [
          { description: "Camera", qty: 4, unitPrice: 300, lineKind: "product", itemId: camera },
          { description: "Installation and programming", qty: 1, unitPrice: 800, lineKind: "product" },
        ],
      });
      const lines = await db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, inv.id));
      expect(lines.map((l) => l.lineKind).sort()).toEqual(["service", "service"]);
      expect(await balance("sales_services", p.dealId)).toBe(2000);
      expect(await balance("sales_products", p.dealId)).toBe(0);
      // one saved before that rule keeps its item under Sales, products when it is edited
      await db.update(schema.invoiceItems).set({ lineKind: "product" }).where(D.and(D.eq(schema.invoiceItems.invoiceId, inv.id), D.eq(schema.invoiceItems.itemId, camera)));
      await db.update(schema.users).set({ role: "admin" }).where(D.eq(schema.users.id, user));
      try {
        await A.updateInvoice(inv.id, { ...base, companyId, customerRef: "PO-1", reason: "PO number", lines: lines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice, lineKind: "service", itemId: l.itemId })) });
      } finally {
        await db.update(schema.users).set({ role: "sales" }).where(D.eq(schema.users.id, user));
      }
      expect([await balance("sales_products", p.dealId), await balance("sales_services", p.dealId)]).toEqual([1200, 800]);
    } finally {
      await setRule({ invoiceItemsOnly: false });
    }
  });

  it("bills and expenses booked to a project add up on it, with its profit from the ledger", async () => {
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Network`, typeKey, valueAed: 10000 });
    await A.createInvoice({ ...base, companyId, kind: "project", dealId: p.dealId, lines: [{ description: "Cabling", qty: 1, unitPrice: 4000, lineKind: "service" }] });
    const b = await P.createBill({ supplierId, supplierRef: `${tag}-B1`, billDate: today, termsDays: 30, category: "cogs", projectDealId: p.dealId, lines: [{ description: "Cable", qty: 10, unitCost: 100 }], vatPct: 5 });
    expect((await db.select().from(schema.bills).where(D.eq(schema.bills.id, b.id)))[0].dealId).toBe(p.dealId);
    await P.createExpense({ paidOn: today, category: "transport", paidTo: "Taxi", description: "Site visits", amount: 150, method: "cash", projectDealId: p.dealId });
    const [m] = await PM.projectMoney(p.dealId);
    expect(m).toMatchObject({ number: p.number, contract: 10000, invoiced: 4000, bills: 1000, expenses: 150 });
    expect(m.profit).toBe(2850);
    const docs = await PM.projectDocs(p.dealId);
    expect([docs.invoices.length, docs.bills.length, docs.expenses.length]).toEqual([1, 1, 1]);
    // a project that does not exist is refused
    await expect(P.createBill({ supplierId, supplierRef: `${tag}-B2`, billDate: today, termsDays: 30, category: "cogs", projectDealId: 999999999, lines: [{ description: "X", qty: 1, unitCost: 1 }] })).rejects.toThrow(/project no longer exists/);
  });

  it("the deal box finds deals by company or deal title, and projects by ZPJ number", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/accounts/deals/route");
    const find = async (qs: string) => ((await (await GET(new NextRequest(`http://localhost/api/accounts/deals?${qs}`))).json()) as { deals: { id: number; title: string }[] }).deals;
    const [deal] = await db.insert(schema.deals).values({ title: `${tag} Printers`, companyId: otherCompany, stage: "quoted", kind: "product", ownerId: user }).returning({ id: schema.deals.id });
    expect((await find(`q=${encodeURIComponent(tag + " Other")}`)).map((d) => d.id)).toContain(deal.id);
    expect((await find(`q=${encodeURIComponent(tag + " Printers")}`)).map((d) => d.id)).toEqual([deal.id]);
    expect((await find(`company=${otherCompany}`)).map((d) => d.id)).toContain(deal.id);
    const p = await PA.createProjectFromAccounts({ companyId, title: `${tag} Solar`, typeKey });
    expect((await find(`kind=project&q=${p.number}`)).map((d) => d.id)).toEqual([p.dealId]);
    expect((await find(`kind=product&q=${p.number}`)).length).toBe(0);
  });

  it("offers '+ New item' on invoices only while selling short is allowed", async () => {
    expect((await ID.invoiceLineRules(orgId)).allowNew).toBe(true);
    await setRule({ negativeStock: "block" });
    expect(await ID.invoiceLineRules(orgId)).toEqual({ itemsOnly: false, allowNew: false });
    await setRule({ negativeStock: "allow" });
  });
});
