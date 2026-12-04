import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { diffSnapshots, editHref, FIELD_LABELS } from "@/lib/doc-edit-rules";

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
vi.mock("@/lib/org", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/org")>();
  return { ...real, currentOrgId: async () => mockOrg.id || real.DEFAULT_ORG_ID };
});

describe("edit rules", () => {
  it("lists only the fields that changed, with readable names", () => {
    const d = diffSnapshots({ total: 1050, issueDate: "2026-12-01", lines: ["A · 1 × 1,000"] }, { total: 1260, issueDate: "2026-12-01", lines: ["A · 1 × 1,200"] }, FIELD_LABELS);
    expect(d).toEqual([
      { field: "Total", before: "1050", after: "1260" },
      { field: "Lines", before: "A · 1 × 1,000", after: "A · 1 × 1,200" },
    ]);
  });

  it("sends an admin to the right edit form for a request", () => {
    expect(editHref("invoice", 5, 9)).toBe("/accounts/invoices/5/edit?request=9");
    expect(editHref("receipt", 5, 9)).toBe("/accounts/payments?edit=5&request=9");
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("editing saved documents and change requests (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let A: typeof import("@/app/(app)/accounts/actions");
  let C: typeof import("@/app/(app)/accounts/change-actions");
  let AD: typeof import("@/lib/accounts-data");
  let E: typeof import("@/lib/doc-edit");
  let orgId = 0, admin = 0, clerk = 0, companyId = 0, savedTrn: string | null = null;
  const tag = `ZZDE${Date.now()}`;
  const day = (back: number) => new Date(Date.now() - back * 86400_000 + 4 * 3600_000).toISOString().slice(0, 10);
  const today = day(0);

  const as = async (id: number, role: "admin" | "sales") => {
    cookieValue = await new SignJWT({ name: tag, email: `${tag}-${id}@example.test`, role }).setProtectedHeader({ alg: "HS256" }).setSubject(String(id)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const balance = async (key: string) =>
    Math.round(Number((await db.execute<{ b: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key}`)).rows[0].b) * 100) / 100;
  const moved = async (keys: string[], fn: () => Promise<unknown>) => {
    const before = await Promise.all(keys.map(balance));
    await fn();
    const after = await Promise.all(keys.map(balance));
    return Object.fromEntries(keys.map((k, i) => [k, Math.round((after[i] - before[i]) * 100) / 100]));
  };
  const line = (unitPrice: number) => [{ description: "Laptop", qty: 1, unitPrice, lineKind: "product" as const }];
  const invoice = (price: number, date = day(5)) => A.createInvoice({ companyId, issueDate: date, termsDays: 30, customerAddress: "Dubai", vatPct: 5, lines: line(price) });
  const edit = (id: number, price: number, extra: Partial<import("@/app/(app)/accounts/actions").InvoiceEditInput> = {}) =>
    A.updateInvoice(id, { companyId, issueDate: day(5), termsDays: 30, customerAddress: "Dubai", vatPct: 5, lines: line(price), reason: "Wrong price", ...extra });
  const entries = (sourceType: string, id: number) =>
    db.select({ purpose: schema.journalEntries.purpose, revision: schema.journalEntries.revision, total: schema.journalEntries.total }).from(schema.journalEntries).where(D.and(D.eq(schema.journalEntries.sourceType, sourceType), D.eq(schema.journalEntries.sourceId, id))).orderBy(schema.journalEntries.id);
  const notes = (userId: number) => db.select({ title: schema.notifications.title }).from(schema.notifications).where(D.and(D.eq(schema.notifications.userId, userId), D.eq(schema.notifications.rule, "change_request")));

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    A = await import("@/app/(app)/accounts/actions");
    C = await import("@/app/(app)/accounts/change-actions");
    AD = await import("@/lib/accounts-data");
    E = await import("@/lib/doc-edit");
    const O = await import("@/app/(app)/accounts/opening-actions");
    const S = await import("@/lib/ledger/setup");
    orgId = (await db.insert(schema.organizations).values({ name: tag }).returning({ id: schema.organizations.id }))[0].id;
    await S.ledgerReady(orgId);
    mockOrg.id = orgId;
    admin = (await db.insert(schema.users).values({ name: `${tag} Admin`, email: `${tag}-a@example.test`, passwordHash: "x", role: "admin", isAccountant: true }).returning({ id: schema.users.id }))[0].id;
    clerk = (await db.insert(schema.users).values({ name: `${tag} Clerk`, email: `${tag}-c@example.test`, passwordHash: "x", role: "sales", apps: ["accounts"] }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values([
      { userId: admin, day: today },
      { userId: clerk, day: today },
    ]);
    const [t] = await db.select().from(schema.settings).where(D.eq(schema.settings.key, "quote_trn"));
    savedTrn = t?.value ?? null;
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100000000000003" }).onConflictDoUpdate({ target: schema.settings.key, set: { value: "100000000000003" } });
    await as(admin, "admin");
    await O.setCutover(day(40));
    companyId = (await A.createCustomerFromAccounts({ name: `${tag} Customer`, address: "Dubai" })).id;
  });

  afterAll(async () => {
    mockOrg.id = 0;
    await db.update(schema.settings).set({ value: savedTrn ?? "" }).where(D.eq(schema.settings.key, "quote_trn"));
  });

  it("refuses an edit from someone who is not an admin", async () => {
    await as(admin, "admin");
    const i = await invoice(1000);
    await as(clerk, "sales");
    await expect(edit(i.id, 1200)).rejects.toThrow(/Admin access/);
  });

  it("edits an invoice under the same number: the old entry is reversed as an edit and the new one posts", async () => {
    await as(admin, "admin");
    const i = await invoice(1000);
    const m = await moved(["ar", "sales_products", "vat_output"], () => edit(i.id, 1200));
    expect(m).toEqual({ ar: 210, sales_products: -200, vat_output: -10 });
    const inv = (await AD.getInvoice(i.id))!;
    expect([inv.number, inv.total, inv.lines[0].unitPrice]).toEqual([i.number, 1260, 1200]);
    expect(await entries("invoice", i.id)).toEqual([
      { purpose: "post", revision: 0, total: 1050 },
      { purpose: "post:edit", revision: 0, total: 1050 },
      { purpose: "post", revision: 1, total: 1260 },
    ]);
    // a second edit takes the next revision, and the ledger still says what the invoice says
    await edit(i.id, 900, { reason: "Discount agreed" });
    expect((await entries("invoice", i.id)).map((e) => `${e.purpose}/${e.revision}`)).toEqual(["post/0", "post:edit/0", "post/1", "post:edit/1", "post/2"]);
    const history = await E.revisionsOf("invoice", i.id);
    expect(history.map((h) => [h.revision, h.reason])).toEqual([
      [2, "Discount agreed"],
      [1, "Wrong price"],
    ]);
    expect((history[1].before as { total: number }).total).toBe(1050);
    expect((history[0].after as { total: number }).total).toBe(945);
  });

  it("keeps a voided document posted once: an edit is the only thing that posts it again", async () => {
    await as(admin, "admin");
    const r = await A.createReceipt({ companyId, paidOn: day(4), amount: 300, method: "cash", allocations: [] });
    await A.voidPayment(r.id, "Typed twice");
    const D2 = await import("@/lib/ledger/documents");
    const { withOrg } = await import("@/lib/org");
    await withOrg(orgId, (tx) => D2.postReceiptDoc(tx, orgId, r.id, admin));
    expect((await entries("receipt", r.id)).map((e) => e.purpose)).toEqual(["post", "post:rev"]);
  });

  it("refuses an invoice total below what is already paid, and a receipt below what it set against invoices", async () => {
    await as(admin, "admin");
    const i = await invoice(1000);
    const r = await A.createReceipt({ companyId, paidOn: day(4), amount: 1050, method: "cash", allocations: [{ invoiceId: i.id, amount: 1050 }] });
    await expect(edit(i.id, 500)).rejects.toThrow(/already paid/);
    await expect(A.updateReceipt(r.id, { paidOn: day(4), amount: 1000, method: "cash", reason: "Less" })).rejects.toThrow(/cannot be less/);
    // more money than the invoice: the rest becomes an advance
    const m = await moved(["cash", "ar", "customer_advances"], () => A.updateReceipt(r.id, { paidOn: day(3), amount: 1100, method: "cash", reason: "Customer paid 1,100" }));
    expect(m).toEqual({ cash: 50, ar: 0, customer_advances: -50 });
    const [alloc] = await db.select().from(schema.paymentAllocations).where(D.eq(schema.paymentAllocations.paymentId, r.id));
    expect(alloc.appliedOn).toBe(day(3));
    expect((await AD.getInvoice(i.id))!.state.key).toBe("paid");
  });

  it("refuses an edit in a closed period", async () => {
    await as(admin, "admin");
    const i = await invoice(1000, day(10));
    await db.update(schema.accountingSettings).set({ lockDate: day(8) }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    try {
      await expect(edit(i.id, 1100, { issueDate: day(2) })).rejects.toThrow(/closed period/);
      const j = await invoice(1000, day(2));
      await expect(edit(j.id, 1100, { issueDate: day(9) })).rejects.toThrow(/closed period/);
    } finally {
      await db.update(schema.accountingSettings).set({ lockDate: null }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    }
  });

  it("lets someone ask; the admins are told, and the edit closes the request and tells the asker", async () => {
    await as(admin, "admin");
    const i = await invoice(500);
    await as(clerk, "sales");
    await expect(C.requestChange({ docType: "invoice", docId: i.id, note: "no" })).rejects.toThrow(/what should change/);
    const r = await C.requestChange({ docType: "invoice", docId: i.id, note: "Price should be 450" });
    await expect(C.requestChange({ docType: "invoice", docId: i.id, note: "Price should be 450 again" })).rejects.toThrow(/already asked/);
    expect((await notes(admin)).map((n) => n.title)).toContain(`${tag} Clerk asks to change invoice ${i.number}`);
    await expect(C.rejectChange(r.id, "Not me")).rejects.toThrow(/Admin access/);

    await as(admin, "admin");
    await edit(i.id, 450, { reason: "As asked", requestId: r.id });
    const [cr] = await db.select().from(schema.changeRequests).where(D.eq(schema.changeRequests.id, r.id));
    expect(cr.status).toBe("approved");
    expect(cr.revisionId).not.toBeNull();
    expect((await notes(clerk)).map((n) => n.title)).toContain(`${i.number} was changed as you asked`);
    await expect(edit(i.id, 440, { requestId: r.id })).rejects.toThrow(/already handled/);
  });

  it("rejects with a reason, and only the asker withdraws", async () => {
    await as(admin, "admin");
    const i = await invoice(700);
    await as(clerk, "sales");
    const r1 = await C.requestChange({ docType: "invoice", docId: i.id, note: "Customer name is wrong" });
    await as(admin, "admin");
    await expect(C.withdrawChange(r1.id)).rejects.toThrow(/Only the person who asked/);
    await C.rejectChange(r1.id, "The name is right");
    const [cr] = await db.select().from(schema.changeRequests).where(D.eq(schema.changeRequests.id, r1.id));
    expect([cr.status, cr.decisionNote]).toEqual(["rejected", "The name is right"]);
    expect((await notes(clerk)).map((n) => n.title)).toContain(`Change to ${i.number} not made`);
    await as(clerk, "sales");
    const r2 = await C.requestChange({ docType: "invoice", docId: i.id, note: "Date should be the 1st" });
    await C.withdrawChange(r2.id);
    expect(await E.pendingRequestsFor("invoice", [i.id])).toEqual([]);
  });
});
