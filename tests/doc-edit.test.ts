import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { diffSnapshots, editHref, FIELD_LABELS, isVoidRequest, voidNote, voidReasonOf } from "@/lib/doc-edit-rules";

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

  it("knows a request to void from a request to change", () => {
    expect(voidNote("invoice", " Wrong customer ")).toBe("Cancel it: Wrong customer");
    expect(voidNote("bill", "Twice")).toBe("Void it: Twice");
    expect(isVoidRequest("Void it: Twice")).toBe(true);
    expect(isVoidRequest("Please void line 2")).toBe(false);
    expect(voidReasonOf("Cancel it: Wrong customer")).toBe("Wrong customer");
  });

  it("sends an admin to the right edit form for a request", () => {
    expect(editHref("invoice", 5, 9)).toBe("/accounts/invoices/5?edit=1&request=9");
    expect(editHref("receipt", 5, 9)).toBe("/accounts/payments?edit=5&request=9");
    expect(editHref("bill", 5, 9)).toBe("/accounts/bills/5?edit=1&request=9");
    expect(editHref("journal", 5, 9)).toBe("/accounts/journals/5/edit?request=9");
    expect(editHref("credit_note", 5, 9)).toBe("/accounts/credit-notes/5?request=9");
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
    companyId = (await A.createCustomerFromAccounts({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Customer`, address: "Dubai" })).id;
  });

  afterAll(async () => {
    mockOrg.id = 0;
    await db.update(schema.settings).set({ value: savedTrn ?? "" }).where(D.eq(schema.settings.key, "quote_trn"));
  });

  it("lets a salesperson with Accounts edit an invoice and cancel it; the admins are told", async () => {
    await as(admin, "admin");
    const i = await invoice(1000);
    await as(clerk, "sales");
    await edit(i.id, 1200);
    const [inv] = await db.select().from(schema.invoices).where(D.eq(schema.invoices.id, i.id));
    expect(inv).toMatchObject({ number: i.number, subtotal: 1200, total: 1260 });
    await A.cancelInvoice(i.id, "Wrong customer");
    expect((await AD.getInvoice(i.id))!.status).toBe("cancelled");
    const told = (id: number) => db.select({ title: schema.notifications.title, body: schema.notifications.body }).from(schema.notifications).where(D.and(D.eq(schema.notifications.userId, id), D.eq(schema.notifications.dedupeKey, `doc_voided:invoice:${i.id}`)));
    const [n] = await told(admin);
    expect(n.title).toContain(`cancelled invoice ${i.number} (AED 1,260`);
    expect(n.body).toBe("Wrong customer");
    expect(await told(clerk)).toEqual([]);
  });

  it("cancels a paid invoice in one step: the money stays as an advance, or its receipt goes with it", async () => {
    await as(clerk, "sales");
    const paid = async (price: number) => {
      const i = await invoice(price);
      const r = await A.recordPayment(i.id, { paidOn: day(4), amount: price * 1.05, method: "cash" });
      return { i, r };
    };
    const a = await paid(1000);
    await expect(A.cancelInvoice(a.i.id, "Duplicate")).rejects.toThrow(/really paid/);
    const kept = await moved(["cash", "ar", "customer_advances", "sales_products"], () => A.cancelInvoice(a.i.id, "Duplicate", { payments: "advance" }));
    expect(kept).toEqual({ cash: 0, ar: 0, customer_advances: -1050, sales_products: 1000 });
    const b = await paid(2000);
    const gone = await moved(["cash", "ar", "customer_advances", "sales_products"], () => A.cancelInvoice(b.i.id, "Duplicate", { payments: "void" }));
    expect(gone).toEqual({ cash: -2100, ar: 0, customer_advances: 0, sales_products: 2000 });
    const [p] = await db.select().from(schema.payments).where(D.eq(schema.payments.id, b.r.id));
    expect([!!p.voidedAt, p.voidReason]).toEqual([true, `${b.i.number} cancelled: Duplicate`]);
    // a receipt that pays two invoices cannot go with one of them, and then nothing is changed
    const [x, y] = [await invoice(300), await invoice(400)];
    await A.createReceipt({ companyId, paidOn: day(4), amount: 735, method: "cash", allocations: [{ invoiceId: x.id, amount: 315 }, { invoiceId: y.id, amount: 420 }] });
    await expect(A.cancelInvoice(x.id, "Duplicate", { payments: "void" })).rejects.toThrow(new RegExp(`also pays ${y.number}`));
    expect((await AD.getInvoice(x.id))!.state.key).toBe("paid");
  });

  it("notices the same sale or payment typed twice, also under the firm's longer name", async () => {
    const { findTwin } = await import("@/lib/doc-twins");
    await as(clerk, "sales");
    const phone = () => `+97150${1000000 + Math.floor(Math.random() * 8999999)}`;
    const short = (await A.createCustomerFromAccounts({ phone: phone(), name: `${tag} Lavisha Computer`, address: "Dubai" })).id;
    const long = (await A.createCustomerFromAccounts({ phone: phone(), name: `${tag} Lavisha Computers Trading L.L.C`, address: "Dubai" })).id;
    const other = (await A.createCustomerFromAccounts({ phone: phone(), name: `${tag} Another Firm`, address: "Dubai" })).id;
    const i = await A.createInvoice({ companyId: short, issueDate: day(5), termsDays: 0, customerAddress: "Dubai", vatPct: 5, lines: line(6100) });
    const r = await A.recordPayment(i.id, { paidOn: day(5), amount: 6405, method: "cash" });
    const inv = (companyId: number, amount = 6405, date = day(3)) => findTwin({ kind: "invoice", companyId, amount, date });
    expect(await inv(long)).toContain(i.number);
    expect(await inv(short)).toContain(i.number);
    expect(await inv(other)).toBeNull();
    expect(await inv(long, 6400)).toBeNull();
    expect(await inv(long, 6405, day(-5))).toBeNull();
    expect(await findTwin({ kind: "receipt", companyId: long, amount: 6405, date: day(4) })).toContain(r.number);
    await A.cancelInvoice(i.id, "Duplicate", { payments: "void" });
    expect(await inv(long)).toBeNull();
    expect(await findTwin({ kind: "receipt", companyId: long, amount: 6405, date: day(4) })).toBeNull();
  });

  it("corrects the customer's own record; the invoice takes it only when it is edited with it", async () => {
    const S = await import("@/app/(app)/sales/customer-actions");
    await as(admin, "admin");
    const i = await invoice(1000);
    await as(clerk, "sales");
    const was = await S.customerDetails(companyId);
    const said = async () => (await db.select({ name: schema.invoices.customerName, trn: schema.invoices.customerTrn }).from(schema.invoices).where(D.eq(schema.invoices.id, i.id)))[0];
    await expect(S.saveCustomerDetails(companyId, { ...was, trn: "123" })).rejects.toThrow(/15 digits/);
    const c = await S.saveCustomerDetails(companyId, { ...was, name: `${tag} Renamed`, trn: "100123456700003" });
    expect(c).toMatchObject({ id: companyId, name: `${tag} Renamed`, trn: "100123456700003", phone: was.phone });
    expect(await said()).toEqual({ name: was.name, trn: was.trn });
    await edit(i.id, 1000);
    expect(await said()).toEqual({ name: was.name, trn: was.trn });
    await edit(i.id, 1000, { updateCustomer: true });
    expect(await said()).toEqual({ name: `${tag} Renamed`, trn: "100123456700003" });
    await S.saveCustomerDetails(companyId, was);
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

  it("starts a new invoice with the default note and terms; an edit changes them and leaving them out keeps them", async () => {
    await as(admin, "admin");
    const S = await import("@/lib/settings");
    const [defNotes, defTerms] = [await S.getSetting("invoice_notes"), await S.getSetting("invoice_terms")];
    const i = await invoice(500);
    expect(await AD.getInvoice(i.id).then((x) => [x!.notes, x!.terms])).toEqual([defNotes, defTerms]);
    await edit(i.id, 500, { notes: "Delivered to site", terms: "One\n\nTwo " });
    expect(await AD.getInvoice(i.id).then((x) => [x!.notes, x!.terms])).toEqual(["Delivered to site", "One\n\nTwo"]);
    await edit(i.id, 600);
    const inv = (await AD.getInvoice(i.id))!;
    expect([inv.notes, inv.terms]).toEqual(["Delivered to site", "One\n\nTwo"]);
    const doc = await (await import("@/lib/doc-views")).invoiceDoc(inv);
    expect(doc.terms).toEqual(["One", "Two"]);
    expect(doc.notes).toContain("Delivered to site");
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

  it("closes a request to void when it is done; other requests no longer apply", async () => {
    await as(admin, "admin");
    const i = await invoice(700);
    const p = await A.createReceipt({ companyId, paidOn: day(4), amount: 250, method: "cash", allocations: [] });
    await as(clerk, "sales");
    const ask = await C.requestChange({ docType: "invoice", docId: i.id, note: voidNote("invoice", "Wrong customer") });
    const other = await C.requestChange({ docType: "receipt", docId: p.id, note: "The date should be the 3rd" });
    await as(admin, "admin");
    await A.cancelInvoice(i.id, "Wrong customer");
    await A.voidPayment(p.id, "Typed twice");
    const rows = await db.select().from(schema.changeRequests).where(D.inArray(schema.changeRequests.id, [ask.id, other.id])).orderBy(D.asc(schema.changeRequests.id));
    expect(rows.map((r) => [r.status, r.decidedBy, r.decisionNote])).toEqual([
      ["approved", admin, ""],
      ["rejected", admin, "The document was voided."],
    ]);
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

  /* ---------- phase B: purchases, notes, journals ---------- */

  const supplier = async () => {
    const P = await import("@/app/(app)/accounts/purchase-actions");
    const id = await P.createSupplierFromAccounts({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Supplier ${Math.random().toString(36).slice(2, 7)}` });
    return { P, supplierId: id };
  };

  it("edits a bill and the payment made against it", async () => {
    await as(admin, "admin");
    const { P, supplierId } = await supplier();
    const ref = `R${Date.now()}`;
    const base = { supplierId, supplierRef: ref, billDate: day(6), termsDays: 30, category: "rent", vatPct: 5, lines: [{ description: "Rent", qty: 1, unitCost: 1000 }] };
    const b = await P.createBill(base);
    const m = await moved(["ap", "exp_rent", "vat_input"], () => P.updateBill(b.id, { ...base, lines: [{ description: "Rent", qty: 1, unitCost: 1200 }], reason: "Wrong rent" }));
    expect(m).toEqual({ ap: -210, exp_rent: 200, vat_input: 10 });
    expect((await entries("bill", b.id)).map((e) => `${e.purpose}/${e.revision}/${e.total}`)).toEqual(["post/0/1050", "post:edit/0/1050", "post/1/1260"]);

    await P.recordSupplierPayment(b.id, { paidOn: day(4), amount: 500, method: "cash" });
    const [pay] = await db.select().from(schema.supplierPayments).where(D.eq(schema.supplierPayments.supplierId, supplierId));
    await expect(P.updateBill(b.id, { ...base, lines: [{ description: "Rent", qty: 1, unitCost: 400 }], reason: "Less" })).rejects.toThrow(/already paid/);
    await expect(P.updateSupplierPayment(pay.id, { paidOn: day(4), amount: 400, method: "cash", reason: "Less" })).rejects.toThrow(/cannot be less/);
    const m2 = await moved(["cash", "ap", "supplier_advances"], () => P.updateSupplierPayment(pay.id, { paidOn: day(4), amount: 600, method: "cash", reason: "Paid 600" }));
    expect(m2).toEqual({ cash: -100, ap: 0, supplier_advances: 100 });
    expect((await E.revisionsOf("supplier_payment", pay.id)).length).toBe(1);
  });

  it("edits an expense and its own payment together", async () => {
    await as(admin, "admin");
    const { P } = await supplier();
    const base = { paidOn: day(3), category: "transport", paidTo: "Taxi", description: "Taxi to client", amount: 100, method: "cash" as const };
    const x = await P.createExpense(base);
    const m = await moved(["cash", "exp_transport"], () => P.updateExpense(x.id, { ...base, amount: 150, reason: "Receipt said 150" }));
    expect(m).toEqual({ cash: -50, exp_transport: 50 });
    const [b] = await db.select().from(schema.bills).where(D.eq(schema.bills.id, x.id));
    expect([b.number, b.total]).toEqual([x.number, 150]);
  });

  it("edits the newest credit note on an invoice, never one that a later note follows", async () => {
    await as(admin, "admin");
    const N = await import("@/app/(app)/accounts/note-actions");
    const i = await invoice(1000);
    const lineId = (await AD.getInvoice(i.id))!.lines[0].id;
    const note = (price: number) => N.createCreditNote(i.id, { issueDate: day(3), reason: "Discount", goodsBack: false, lines: [{ itemId: lineId, qty: 1, unitPrice: price }] });
    await note(100);
    const [cn] = await db.select().from(schema.creditNotes).where(D.eq(schema.creditNotes.invoiceId, i.id));
    const change = (price: number, extra = {}) => N.updateCreditNote(cn.id, { issueDate: day(3), noteReason: "Bigger discount", lines: [{ itemId: lineId, qty: 1, unitPrice: price }], reason: "Agreed 200", ...extra });
    const m = await moved(["ar", "vat_output"], () => change(200));
    expect(m).toEqual({ ar: -105, vat_output: 5 });
    expect((await AD.getInvoice(i.id))!.creditedTotal).toBe(210);
    await expect(change(1000)).rejects.toThrow(/Cancel the document/);
    // paid in full: a bigger note would leave the invoice worth less than is paid
    await A.createReceipt({ companyId, paidOn: day(2), amount: 840, method: "cash", allocations: [{ invoiceId: i.id, amount: 840 }] });
    await expect(change(300)).rejects.toThrow(/Take the payment off/);
    await note(50);
    await expect(change(150)).rejects.toThrow(/newest note/);
  });

  it("edits a debit note; its entry under the bill is reversed and posted again", async () => {
    await as(admin, "admin");
    const { P, supplierId } = await supplier();
    const N = await import("@/app/(app)/accounts/note-actions");
    const b = await P.createBill({ supplierId, supplierRef: `D${Date.now()}`, billDate: day(6), termsDays: 30, category: "rent", vatPct: 5, lines: [{ description: "Rent", qty: 1, unitCost: 1000 }] });
    const [line] = await db.select().from(schema.billItems).where(D.eq(schema.billItems.billId, b.id));
    await N.createDebitNote(b.id, { issueDate: day(3), reason: "Overcharged", lines: [{ itemId: line.id, qty: 1, unitPrice: 100 }] });
    const [dn] = await db.select().from(schema.debitNotes).where(D.eq(schema.debitNotes.billId, b.id));
    const m = await moved(["ap", "vat_input"], () => N.updateDebitNote(dn.id, { issueDate: day(3), noteReason: "Overcharged", supplierRef: "CN-9", lines: [{ itemId: line.id, qty: 1, unitPrice: 50 }], reason: "Only 50 off" }));
    expect(m).toEqual({ ap: -52.5, vat_input: 2.5 });
    expect((await entries("bill", b.id)).filter((e) => e.purpose.startsWith("debit")).map((e) => `${e.purpose}/${e.revision}`)).toEqual([`debit:${dn.id}/0`, `debit:${dn.id}:edit/0`, `debit:${dn.id}/1`]);
    const [after] = await db.select().from(schema.debitNotes).where(D.eq(schema.debitNotes.id, dn.id));
    expect([after.total, after.supplierRef]).toEqual([52.5, "CN-9"]);
  });

  it("corrects a hand-typed journal: reversed on its own date, posted again under a new number", async () => {
    await as(admin, "admin");
    const L = await import("@/app/(app)/accounts/ledger-actions");
    const acc = async (key: string) => (await db.select({ id: schema.ledgerAccounts.id }).from(schema.ledgerAccounts).where(D.and(D.eq(schema.ledgerAccounts.organizationId, orgId), D.eq(schema.ledgerAccounts.systemKey, key))))[0].id;
    const [office, cash] = [await acc("exp_office"), await acc("cash")];
    const lines = (n: number) => [
      { accountId: office, debit: n, credit: 0 },
      { accountId: cash, debit: 0, credit: n },
    ];
    const j = await L.postJournal({ date: day(5), memo: "Stationery", lines: lines(100) });
    await as(clerk, "sales");
    await expect(L.updateJournal(j.id, { date: day(5), memo: "Stationery", lines: lines(150), reason: "x".repeat(5) })).rejects.toThrow(/Admin access/);
    await as(admin, "admin");
    const m = await moved(["exp_office", "cash"], () => L.updateJournal(j.id, { date: day(5), memo: "Stationery and toner", lines: lines(150), reason: "Toner left out" }));
    expect(m).toEqual({ exp_office: 50, cash: -50 });
    const history = await E.revisionsOf("journal", j.id);
    expect(history.length).toBe(1);
    await expect(L.updateJournal(j.id, { date: day(5), memo: "Again", lines: lines(160), reason: "Again" })).rejects.toThrow(/already reversed/);
  });
});
