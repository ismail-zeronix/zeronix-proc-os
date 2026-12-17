import "dotenv/config";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { billLines, checks, num, roundOffOf, sums, type DocRules, type DocState } from "@/components/doc-editor/state";
import type { BillInput } from "@/app/(app)/accounts/purchase-actions";
import { draftBill, draftBillInput, vatTypesOf, type BillSupplier } from "@/lib/mcp/bill-draft";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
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

/** Supplier bills through the Claude connector (lib/mcp/bill-tools.ts): what Claude read becomes a draft, a person posts it. */

const supplier: BillSupplier = { id: 7, name: "Gulf Distribution", trn: "100123456700003", termsDays: 30, isActive: true };
const rules: DocRules = { itemsOnly: false, ourTrn: "100000000000003", stockStart: null, targetMargin: 15 };
const read = (over: object = {}, o: { supplier?: Partial<BillSupplier>; closed?: string } = {}) =>
  draftBill(draftBillInput.parse({ supplier_id: 7, bill_number: "INV-1", bill_date: "2026-12-01", vat_type: "vat", lines: [{ description: "Laptop\n16GB", qty: 2, unit_price_aed: 1000 }], total_aed: 2100, ...over }), { ...supplier, ...o.supplier }, { today: "2026-12-15", closed: o.closed });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return "saved";
};

describe("a bill Claude read, as a draft", () => {
  it("fills in the form with the supplier's terms, ready to save", () => {
    const d = read();
    expect(d).toMatchObject({ title: "Gulf Distribution · INV-1", warnings: [], totals: { beforeVatAed: 2000, vatAed: 100, rcmVatAed: 0, roundOffAed: 0, totalAed: 2100 } });
    expect(d.state).toMatchObject({ supplierId: "7", supplierRef: "INV-1", date: "2026-12-01", termsDays: 30, category: "cogs", vatOverride: "", roundOff: "" });
    expect(billLines(d.state)).toMatchObject([{ description: "Laptop\n16GB", qty: 2, unitCost: 1000, taxCode: "SR" }]);
    expect(checks(d.state, rules).why).toBeNull();
  });

  it("keeps the three VAT types apart", () => {
    expect(read({ vat_type: "rcm", total_aed: 2000 }).totals).toEqual({ beforeVatAed: 2000, vatAed: 0, rcmVatAed: 100, roundOffAed: 0, totalAed: 2000 });
    expect(read({ vat_type: "zero", total_aed: 2000 }).totals).toEqual({ beforeVatAed: 2000, vatAed: 0, rcmVatAed: 0, roundOffAed: 0, totalAed: 2000 });
    // a reverse charge bill whose total was read with VAT is a mistake, not a rounding
    expect(code(() => read({ vat_type: "rcm" }))).toBe("TOTAL_MISMATCH");
    expect(vatTypesOf(["SR", "RC", "RC", "OS", "EX", "IM"])).toEqual(["vat", "rcm", "zero", "import"]);
  });

  it("takes the VAT as printed when it is off by rounding only", () => {
    const two = [{ description: "A", qty: 1, unit_price_aed: 10.1, vat_aed: 0.5 }, { description: "B", qty: 1, unit_price_aed: 100 }];
    const d = read({ lines: two, total_aed: 115.6 });
    expect(d.totals).toMatchObject({ beforeVatAed: 110.1, vatAed: 5.5, roundOffAed: 0, totalAed: 115.6 });
    expect(code(() => read({ lines: [{ description: "A", qty: 1, unit_price_aed: 100, vat_aed: 50 }], total_aed: 150 }))).toBe("INVALID_VAT");
    expect(code(() => read({ vat_type: "rcm", lines: [{ description: "A", qty: 1, unit_price_aed: 100, vat_aed: 5 }], total_aed: 100 }))).toBe("INVALID_VAT");
    expect(code(() => read({ vat_type: "zero", lines: [{ description: "A", qty: 1, unit_price_aed: 100, vat_aed: 0 }], total_aed: 100 }))).toBe("saved");
  });

  it("keeps up to one dirham as round-off and refuses more", () => {
    for (const [total, off] of [[2101, 1], [2099, -1], [2099.75, -0.25]]) {
      const d = read({ total_aed: total });
      expect(d.totals).toMatchObject({ roundOffAed: off, totalAed: total });
      expect([roundOffOf(d.state), sums(d.state).tax.total]).toEqual([off, total]);
      expect(checks(d.state, rules).why).toBeNull();
    }
    expect(code(() => read({ total_aed: 2101.01 }))).toBe("TOTAL_MISMATCH");
    expect(code(() => read({ total_aed: 2098.99 }))).toBe("TOTAL_MISMATCH");
  });

  it("keeps the due date as days, within a year of the bill", () => {
    expect(read({ due_date: "2027-01-15" }).state.termsDays).toBe(45);
    expect(read({ due_date: "2026-12-01" }).state.termsDays).toBe(0);
    expect(code(() => read({ due_date: "2026-11-30" }))).toBe("INVALID_DATE");
    expect(code(() => read({ due_date: "2027-12-02" }))).toBe("INVALID_DATE");
    expect(code(() => read({ bill_date: "2026-12-16" }))).toBe("INVALID_DATE");
    expect(code(() => read({}, { supplier: { isActive: false } }))).toBe("SUPPLIER_INACTIVE");
  });

  it("refuses input it would have to change", () => {
    const bad = (over: object) => draftBillInput.safeParse({ supplier_id: 7, bill_number: "1", bill_date: "2026-12-01", vat_type: "vat", lines: [{ description: "A", qty: 1, unit_price_aed: 1 }], total_aed: 1.05, ...over }).success;
    expect(bad({})).toBe(true);
    expect(bad({ lines: [{ description: "A", qty: 100, unit_price_aed: 10.555 }] })).toBe(false);
    expect(bad({ lines: [{ description: "A", qty: 0, unit_price_aed: 1 }] })).toBe(false);
    expect(bad({ lines: [] })).toBe(false);
    expect(bad({ lines: Array(51).fill({ description: "A", qty: 1, unit_price_aed: 1 }) })).toBe(false);
    expect(bad({ bill_number: "x".repeat(61) })).toBe(false);
    expect(bad({ bill_date: "2026-02-31" })).toBe(false);
    expect(bad({ vat_type: "exempt" })).toBe(false);
  });

  it("warns about what a person must look at", () => {
    expect(read({ is_proforma: true }).warnings[0]).toMatch(/proforma/);
    expect(checks(read({ is_proforma: true }).state, rules).why).toMatch(/proforma/);
    const wrong = read({ buyer_name_on_bill: "Some Other LLC", notes: "Paid by card" });
    expect(wrong.warnings).toEqual([expect.stringMatching(/Some Other LLC.*may not be claimable/)]);
    expect(wrong.state.notes).toMatch(/^Paid by card\n.*Some Other LLC/);
    expect(read({ buyer_name_on_bill: "ZERONIX TECHNOLOGY LLC" }).warnings).toEqual([]);
    expect(read({}, { supplier: { trn: "" } }).warnings[0]).toMatch(/no TRN/);
    expect(read({ vat_type: "zero", total_aed: 2000 }, { supplier: { trn: "" } }).warnings).toEqual([]);
    expect(read({}, { closed: "the books are locked" }).warnings[0]).toMatch(/the books are locked/);
    const free = { lines: [{ description: "Laptop", qty: 2, unit_price_aed: 1000 }, { description: "Bag", qty: 2, unit_price_aed: 0 }] };
    expect(read(free).warnings[0]).toMatch(/no price/);
    expect(read({ ...free, category: "rent" }).warnings).toEqual([]);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("supplier bills through the connector (needs the test database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let tools: typeof import("@/lib/mcp/tools").mcpTools;
  let P: typeof import("@/app/(app)/accounts/purchase-actions");
  let N: typeof import("@/app/(app)/accounts/note-actions");
  let E: typeof import("@/app/(app)/sales/editor-actions");
  let PD: typeof import("@/lib/purchases-data");
  let L: typeof import("@/lib/doc-drafts");
  let V: typeof import("@/lib/ledger/vat");
  let route: typeof import("@/app/api/mcp/bill-scan/route");
  const tag = `ZZMB${Date.now()}`;
  const dir = mkdtempSync(path.join(tmpdir(), "zz-scans-"));
  const day = (back: number) => new Date(Date.now() + 4 * 3600_000 - back * 86400_000).toISOString().slice(0, 10);
  let orgId = 0, claude = 0, colleague = 0, seller = 0, supplierId = 0;
  let ref = 0;
  type Ctx = Parameters<(typeof tools)[number]["call"]>[1];
  let ctx: Ctx, sellerCtx: Ctx, colleagueCtx: Ctx;
  type Out = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  const tool = (n: string) => tools.find((t) => t.name === n)!;
  const call = async (n: string, args: object, c: Ctx = ctx) => (await tool(n).call(args as Record<string, unknown>, c)).structuredContent as Out;
  const as = async (id: number) => {
    cookieValue = await new SignJWT({ name: tag, email: `${tag}-${id}@example.test`, role: "sales" }).setProtectedHeader({ alg: "HS256" }).setSubject(String(id)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const bill = (over: object = {}) => ({ supplier_id: supplierId, bill_number: `${tag}-${++ref}`, bill_date: day(3), vat_type: "vat", lines: [{ description: "Laptops", qty: 2, unit_price_aed: 1000 }], total_aed: 2100, buyer_name_on_bill: "Zeronix", ...over });
  const balance = async (key: string) =>
    Math.round(Number((await db.execute<{ b: number }>(D.sql`SELECT coalesce(sum(l.debit - l.credit), 0)::float b FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.organization_id = ${orgId} AND a.system_key = ${key}`)).rows[0].b) * 100) / 100;
  const moved = async (keys: string[], fn: () => Promise<unknown>) => {
    const before = await Promise.all(keys.map(balance));
    await fn();
    const after = await Promise.all(keys.map(balance));
    return Object.fromEntries(keys.map((k, i) => [k, Math.round((after[i] - before[i]) * 100) / 100]));
  };
  const lines = async () => Number((await db.execute<{ n: number }>(D.sql`SELECT count(*)::int n FROM journal_lines WHERE organization_id = ${orgId}`)).rows[0].n);
  const ledgerBalanced = async () => expect(Math.round(Number((await db.execute<{ d: number }>(D.sql`SELECT coalesce(sum(debit - credit), 0)::float d FROM journal_lines WHERE organization_id = ${orgId}`)).rows[0].d) * 100)).toBe(0);
  /** Opens a draft as the signed-in person and saves it the way the bill form does. */
  const post = async (user: number, draftId: number, change: Partial<DocState> = {}) => {
    const opened = await L.newDocDraft(orgId, user, "bill", draftId, true);
    const s = { ...(opened!.data as DocState), ...change };
    return P.createBill({ supplierId: Number(s.supplierId), supplierRef: s.supplierRef, billDate: s.date, termsDays: s.termsDays, category: s.category, lines: billLines(s) as BillInput["lines"], vatAmount: s.vatOverride ? num(s.vatOverride) : null, roundOff: roundOffOf(s), proforma: s.proforma, notes: s.notes, draftId });
  };
  const pdf = Buffer.from("%PDF-1.4\nscan");
  const upload = (url: string, files: { name: string; data: Buffer }[] = [{ name: "bill.pdf", data: pdf }]) => {
    const form = new FormData();
    for (const f of files) form.append("file", new File([new Uint8Array(f.data)], f.name));
    const sent = new Request(url, { method: "POST", body: form });
    return sent.arrayBuffer().then((body) => route.POST(new Request(url, { method: "POST", body, headers: { "content-type": sent.headers.get("content-type")!, "content-length": String(body.byteLength) } })));
  };

  beforeAll(async () => {
    process.env.FILES_DIR = dir;
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    tools = (await import("@/lib/mcp/tools")).mcpTools;
    P = await import("@/app/(app)/accounts/purchase-actions");
    N = await import("@/app/(app)/accounts/note-actions");
    E = await import("@/app/(app)/sales/editor-actions");
    PD = await import("@/lib/purchases-data");
    L = await import("@/lib/doc-drafts");
    V = await import("@/lib/ledger/vat");
    route = await import("@/app/api/mcp/bill-scan/route");
    orgId = (await db.insert(schema.organizations).values({ name: tag }).returning({ id: schema.organizations.id }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    mockOrg.id = orgId;
    const mk = async (n: string, apps: string[]) => (await db.insert(schema.users).values({ name: `${tag} ${n}`, email: `${tag}-${n}@example.test`, passwordHash: "x", role: "sales", apps, isAccountant: apps.includes("accounts") }).returning({ id: schema.users.id }))[0].id;
    claude = await mk("c", ["accounts", "files"]);
    colleague = await mk("k", ["accounts", "files"]);
    seller = await mk("s", ["crm", "sales", "files"]);
    await db.insert(schema.attendancePunches).values([claude, colleague, seller].map((userId) => ({ userId, day: day(0) })));
    const ctxOf = (id: number, finance: boolean): Ctx => ({
      auth: { grantId: 0, userId: id, name: tag, email: `${tag}-${id}@example.test`, orgId, sv: 1, write: true, role: "sales", apps: finance ? ["accounts", "files"] : ["crm", "sales", "files"], seesAll: false, finance },
      viewer: { id, seesAll: false },
      base: "https://portal.test",
    });
    [ctx, colleagueCtx, sellerCtx] = [ctxOf(claude, true), ctxOf(colleague, true), ctxOf(seller, false)];
    await as(claude);
    await (await import("@/app/(app)/accounts/opening-actions")).setCutover(day(40));
    supplierId = (await call("create_supplier", { name: `${tag}  Distribution`, trn: "100 1234 5670 0003".replace(/ /g, ""), emirate: "Dubai" })).supplierId;
  });
  afterAll(() => {
    mockOrg.id = 0;
    rmSync(dir, { recursive: true, force: true });
  });

  it("is only for people with Accounts", async () => {
    for (const n of ["find_supplier", "list_bills", "create_supplier", "create_draft_bill"]) {
      expect([n, tool(n).allowed(ctx.auth), tool(n).allowed(sellerCtx.auth)]).toEqual([n, true, false]);
      expect(tool(n).deniedText).toMatch(/Accounts app/);
    }
    expect(["create_supplier", "create_draft_bill"].every((n) => tool(n).write) && !tool("find_supplier").write && !tool("list_bills").write).toBe(true);
    // the action checks it again, whatever the list says
    await expect(call("create_draft_bill", bill(), sellerCtx)).rejects.toThrow(/accounts team/);
  });

  it("adds a supplier once, by name, TRN or phone", async () => {
    const [row] = await db.select().from(schema.suppliers).where(D.eq(schema.suppliers.id, supplierId));
    expect(row).toMatchObject({ trn: "100123456700003", phone: "", location: "Dubai", country: "AE" });
    expect(row.notes).toMatch(/via Claude/);
    const again = (args: object) => expect(call("create_supplier", args)).rejects;
    await again({ name: `${tag.toLowerCase()} distribution` }).toMatchObject({ code: "DUPLICATE", details: { supplierId } });
    await again({ name: `${tag} Other`, trn: "100123456700003" }).toMatchObject({ code: "DUPLICATE", details: { supplierId } });
    await again({ name: `${tag} Other`, trn: "12345" }).toThrow(/15 digits/);
    await again({ name: `${tag} Other`, phone: "12" }).toThrow(/Phone/);
    const phone = `+97150${1000000 + Math.floor(Math.random() * 8999999)}`;
    const b = await call("create_supplier", { name: `${tag} Phones`, phone });
    await again({ name: `${tag} Other`, phone: phone.replace("+971", "0") }).toMatchObject({ code: "DUPLICATE", details: { supplierId: b.supplierId } });
  });

  it("finds a supplier by name, TRN and bill number, also one switched off with nothing open", async () => {
    const [old] = await db.insert(schema.suppliers).values({ name: `${tag} 100% Old`, isActive: false }).returning({ id: schema.suppliers.id });
    expect((await call("find_supplier", { query: `${tag} 100%` })).suppliers).toMatchObject([{ id: old.id, active: false, openBills: 0 }]);
    const r = await P.createBill({ supplierId, supplierRef: `${tag} / 77`, billDate: day(3), termsDays: 0, category: "rent", lines: [{ description: "Rent", qty: 1, unitCost: 10, taxCode: "SR" }] });
    const number = (await PD.getBill(r.id))!.number;
    for (const query of ["100-1234-5670-0003", `${tag}/77`, number]) {
      expect((await call("find_supplier", { query })).suppliers).toMatchObject([{ id: supplierId, trn: "100123456700003", openBills: 1, link: `https://portal.test/accounts/suppliers/${supplierId}` }]);
    }
  });

  it("saves one shared draft that posts nothing, also when it is sent twice at once", async () => {
    const before = [await lines(), (await PD.payables()).owed, (await V.vatReturnFor(db, orgId, day(30), day(0))).boxes];
    const args = bill({ is_proforma: false });
    const two = await Promise.allSettled([call("create_draft_bill", args), call("create_draft_bill", { ...args, bill_number: ` ${args.bill_number.toLowerCase()} ` })]);
    expect(two.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    const d = (two.find((x) => x.status === "fulfilled") as PromiseFulfilledResult<Out>).value;
    expect((two.find((x) => x.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "DUPLICATE", details: { draftId: d.draftId } });
    expect(d).toMatchObject({ status: "draft", beforeVatAed: 2000, vatAed: 100, rcmVatAed: 0, roundOffAed: 0, totalAed: 2100, warnings: [], link: `https://portal.test/accounts/bills/new?draft=${d.draftId}` });
    expect([await lines(), (await PD.payables()).owed, (await V.vatReturnFor(db, orgId, day(30), day(0))).boxes]).toEqual(before);
    // the audit trail says who and what, and never the upload link
    const log = await db.select().from(schema.auditLog).where(D.and(D.eq(schema.auditLog.action, "claude.create_draft_bill"), D.eq(schema.auditLog.entityId, d.draftId)));
    expect(log).toHaveLength(1);
    expect(log[0].userId).toBe(claude);
    expect(JSON.stringify(log[0])).not.toContain(new URL(d.uploadLink).searchParams.get("token"));

    // a colleague in Accounts sees it and posts it; someone without Accounts does not see it
    expect((await L.myDrafts(orgId, colleague, "bill", true)).map((x) => [x.id, x.shared])).toContainEqual([d.draftId, true]);
    expect(await L.newDocDraft(orgId, seller, "bill", d.draftId, false)).toBeNull();
    await as(seller);
    await E.deleteDraft(d.draftId);
    await expect(E.saveDraft({ id: d.draftId, type: "bill", docId: null, version: 0, title: "x", total: 0, data: {} })).rejects.toThrow();
    await as(colleague);
    const m = await moved(["ap", "inventory", "vat_input"], () => post(colleague, d.draftId));
    expect(m).toEqual({ ap: -2100, inventory: 2000, vat_input: 100 });
    await expect(post(colleague, d.draftId).catch((e) => Promise.reject(e))).rejects.toThrow();
    await expect(call("create_draft_bill", args)).rejects.toMatchObject({ code: "DUPLICATE", details: { billId: expect.any(Number) } });
    await as(claude);
  });

  it("puts a reverse charge bill in both VAT boxes once it is posted", async () => {
    const d = await call("create_draft_bill", bill({ vat_type: "rcm", total_aed: 2000 }));
    expect(d).toMatchObject({ vatAed: 0, rcmVatAed: 100, totalAed: 2000 });
    const box = async (n: string) => (await V.vatReturnFor(db, orgId, day(30), day(0))).boxes.rows.find((r) => r.box === n)!.vat;
    const before = [await box("3"), await box("10")] as number[];
    expect(await moved(["ap", "vat_input_rc", "vat_output_rc"], () => post(claude, d.draftId))).toEqual({ ap: -2000, vat_input_rc: 100, vat_output_rc: -100 });
    expect([await box("3"), await box("10")]).toEqual(before.map((v) => v + 100));
    await ledgerBalanced();
  });

  it("books the supplier's rounding either way, and a debit note that clears the bill takes it back", async () => {
    for (const [total, off] of [[2100.5, 0.5], [2099.25, -0.75]]) {
      const d = await call("create_draft_bill", bill({ total_aed: total }));
      expect(d.roundOffAed).toBe(off);
      let id = 0;
      expect(await moved(["ap", "rounding", "vat_input"], async () => (id = (await post(claude, d.draftId)).id))).toEqual({ ap: -total, rounding: off, vat_input: 100 });
      const b = (await PD.getBill(id))!;
      expect([b.total, b.roundOff, b.state.balance]).toEqual([total, off, total]);
      const back = await moved(["ap", "rounding", "vat_input"], () => N.createDebitNote(id, { issueDate: day(0), reason: "All returned", supplierRef: "", lines: [{ itemId: b.lines[0].id, qty: 2, unitPrice: 1000 }] }));
      expect(back).toEqual({ ap: total, rounding: -off, vat_input: -100 });
      expect((await PD.getBill(id))!.state.balance).toBe(0);
      await ledgerBalanced();
    }
    await expect(P.createBill({ supplierId, supplierRef: `${tag}-x`, billDate: day(3), termsDays: 0, category: "cogs", lines: [{ description: "A", qty: 1, unitCost: 100, taxCode: "SR" }], roundOff: 1.5 })).rejects.toThrow(/round-off/);
  });

  it("keeps a proforma as a draft until the tax invoice comes", async () => {
    const d = await call("create_draft_bill", bill({ is_proforma: true }));
    expect(d.warnings).toEqual([expect.stringMatching(/proforma/)]);
    await expect(post(claude, d.draftId)).rejects.toThrow(/proforma/);
    expect(await L.newDocDraft(orgId, claude, "bill", d.draftId, true)).not.toBeNull();
    await post(claude, d.draftId, { proforma: false, supplierRef: `${tag}-TAX` });
    expect(await L.newDocDraft(orgId, claude, "bill", d.draftId, true)).toBeNull();
  });

  it("takes the scan through the link once, and it follows the bill", async () => {
    const F = schema.files;
    const scansOf = (type: string, id: number) => db.select().from(F).where(D.and(D.eq(F.relatedType, type), D.eq(F.relatedId, id)));
    const d = await call("create_draft_bill", bill());
    expect((await upload(d.uploadLink, [{ name: "bill.pdf", data: Buffer.from("MZ not a pdf") }])).status).toBe(415);
    expect((await upload(d.uploadLink.replace(/.{6}$/, "AAAAAA"))).status).toBe(410);
    const r = await Promise.all([upload(d.uploadLink), upload(d.uploadLink)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 410]);
    expect((await upload(d.uploadLink)).status).toBe(410);
    expect(await scansOf("bill_draft", d.draftId)).toMatchObject([{ name: "bill.pdf", mime: "application/pdf", uploadedBy: claude, folder: "suppliers" }]);
    expect(readdirSync(dir)).toHaveLength(1);
    const { id } = await post(claude, d.draftId);
    expect(await scansOf("bill_draft", d.draftId)).toEqual([]);
    expect(await scansOf("bill", id)).toHaveLength(1);
    // Files shows it to Accounts only
    const { listFiles } = await import("@/lib/files-data");
    expect(await listFiles({ id: seller, seesAll: true }, { relatedType: "bill", relatedId: id })).toEqual([]);
    expect(await listFiles({ id: claude, seesAll: true }, { relatedType: "bill", relatedId: id, finance: true })).toHaveLength(1);

    // an hour later, or with the person switched off, the link is dead
    const old = await call("create_draft_bill", bill());
    await db.update(schema.docDrafts).set({ uploadUntil: new Date(Date.now() - 1000) }).where(D.eq(schema.docDrafts.id, old.draftId));
    expect((await upload(old.uploadLink)).status).toBe(410);
    await db.update(schema.docDrafts).set({ uploadUntil: new Date(Date.now() + 60_000) }).where(D.eq(schema.docDrafts.id, old.draftId));
    await db.update(schema.users).set({ isActive: false }).where(D.eq(schema.users.id, claude));
    expect((await upload(old.uploadLink)).status).toBe(410);
    await db.update(schema.users).set({ isActive: true }).where(D.eq(schema.users.id, claude));
    // a deleted draft takes its scan along, from the disk too
    expect((await upload(old.uploadLink, [{ name: "photo.pdf", data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) }])).status).toBe(200);
    expect(await scansOf("bill_draft", old.draftId)).toMatchObject([{ name: "photo.jpg", mime: "image/jpeg" }]);
    await E.deleteDraft(old.draftId);
    expect(await scansOf("bill_draft", old.draftId)).toEqual([]);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it("lists bills by status, VAT type, supplier and date", async () => {
    const s = (await call("create_supplier", { name: `${tag} Listed` })).supplierId;
    const mk = (over: object) => call("create_draft_bill", bill({ supplier_id: s, ...over }));
    const a = await mk({ bill_date: day(9) });
    const b = await mk({ vat_type: "rcm", total_aed: 2000 });
    const c = await mk({ vat_type: "zero", total_aed: 2000, is_proforma: true });
    const list = async (args: object, who = ctx) => call("list_bills", { supplier_id: s, ...args }, who);
    expect((await list({ status: "draft" }, colleagueCtx)).bills.map((x: Out) => [x.draftId, x.vatTypes[0], !!x.proforma])).toEqual([[c.draftId, "zero", true], [b.draftId, "rcm", false], [a.draftId, "vat", false]]);
    expect(await list({ status: "draft", vat_type: "rcm" })).toMatchObject({ count: 1, totalAed: 2000 });
    expect((await list({})).count).toBe(0);
    const one = await post(claude, a.draftId);
    await post(claude, b.draftId);
    expect((await list({})).bills.map((x: Out) => x.vatTypes)).toEqual([["rcm"], ["vat"]]);
    expect((await list({ vat_type: "vat" })).bills).toMatchObject([{ id: one.id, beforeVatAed: 2000, vatAed: 100, totalAed: 2100, balanceAed: 2100 }]);
    expect((await list({ from: day(5) })).count).toBe(1);
    expect((await list({ to: day(5) })).bills.map((x: Out) => x.id)).toEqual([one.id]);
    expect((await list({ status: "paid" })).count).toBe(0);
    const line = (await PD.getBill(one.id))!.lines[0].id;
    await N.createDebitNote(one.id, { issueDate: day(0), reason: "All back", supplierRef: "", lines: [{ itemId: line, qty: 2, unitPrice: 1000 }] });
    expect((await list({ status: "draft" })).count).toBe(1);
    await expect(list({ from: day(1), to: day(5) })).rejects.toThrow(/after/);
  });

  it("warns about a bill dated in a locked period", async () => {
    await db.update(schema.accountingSettings).set({ lockDate: day(10) }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    const d = await call("create_draft_bill", bill({ bill_date: day(12) }));
    expect(d.warnings).toEqual([expect.stringMatching(/cannot be posted.*closed period/)]);
    await db.update(schema.accountingSettings).set({ lockDate: null }).where(D.eq(schema.accountingSettings.organizationId, orgId));
  });
});
