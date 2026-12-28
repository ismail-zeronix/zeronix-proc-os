import "dotenv/config";
import { SaxesParser } from "saxes";
import { SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { checkDoc, pintAeXml, stableUuid, tinOf, transactionFlags, unitCode, type EDoc } from "@/lib/tax/einvoice-ae";
import { createTestOrg } from "./helpers/orgs";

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

/** Element paths in document order, and the text of each; throws when the XML is not well formed. */
function parse(xml: string) {
  const p = new SaxesParser({ xmlns: false });
  const stack: string[] = [];
  const order: string[] = [];
  const text = new Map<string, string[]>();
  let attrs = new Map<string, Record<string, string>>();
  p.on("opentag", (t) => {
    stack.push(t.name);
    const path = stack.join("/");
    order.push(path);
    attrs.set(path, t.attributes as Record<string, string>);
  });
  p.on("text", (s) => {
    if (!s.trim()) return;
    const path = stack.join("/");
    text.set(path, [...(text.get(path) ?? []), s]);
  });
  p.on("closetag", () => stack.pop());
  p.on("error", (e) => {
    throw e;
  });
  p.write(xml).close();
  const at = (path: string) => text.get(path) ?? [];
  attrs = new Map(attrs);
  return { order, at, attr: (path: string) => attrs.get(path) ?? {} };
}

const party = { name: "Gulf Horizon IT LLC", trn: "100123456700003", street: "Office 12, Al Quoz 1", city: "Dubai", region: "dubai", country: "AE" };
const doc = (over: Partial<EDoc> = {}): EDoc => ({
  type: "invoice",
  number: "INV-0001",
  uuid: "9f1b6a5e-1c2d-5e3f-8a4b-0c1d2e3f4a5b",
  issueDate: "2027-01-05",
  dueDate: "2027-02-04",
  currency: "AED",
  buyerRef: "PO 77",
  seller: { ...party, iban: "AE07 0331 2345 6789 0123 456", bankName: "Bank" },
  buyer: { name: "Al Noor <Trading> & Co", trn: "100765432100003", street: "Shop 3", city: "Sharjah", region: "sharjah", country: "AE" },
  lines: [
    { name: "Laptop 14", description: "Laptop 14\n16 GB, 512 GB", sku: "ITM-00001", qty: 2, unit: "pcs", kind: "product", unitPrice: 1500, net: 3000, vat: 150, code: "SR" },
    { name: "Set-up", description: "Set-up", sku: "", qty: 1.5, unit: "hour", kind: "service", unitPrice: 100.125, net: 150.19, vat: 7.51, code: "SR" },
    { name: "Visa fee", description: "Visa fee", sku: "", qty: 1, unit: "", kind: "service", unitPrice: 50, net: 50, vat: 0, code: "OS" },
  ],
  parts: [
    { code: "SR", net: 3150.19, tax: 157.51 },
    { code: "OS", net: 50, tax: 0 },
  ],
  subtotal: 3200.19,
  vat: 157.51,
  total: 3357.7,
  ...over,
});

describe("UAE e-invoice file (PINT AE)", () => {
  it("writes a well-formed invoice with the PINT AE header, parties, tax and lines in UBL order", () => {
    const x = parse(pintAeXml(doc(), (p) => (p.region === "dubai" ? "Dubai" : "Sharjah")));
    const top = x.order.filter((p) => p.split("/").length === 2).map((p) => p.split("/")[1]);
    expect(top).toEqual([
      "cbc:CustomizationID",
      "cbc:ProfileID",
      "cbc:ProfileExecutionID",
      "cbc:ID",
      "cbc:UUID",
      "cbc:IssueDate",
      "cbc:DueDate",
      "cbc:InvoiceTypeCode",
      "cbc:DocumentCurrencyCode",
      "cbc:BuyerReference",
      "cac:AccountingSupplierParty",
      "cac:AccountingCustomerParty",
      "cac:PaymentMeans",
      "cac:TaxTotal",
      "cac:LegalMonetaryTotal",
      "cac:InvoiceLine",
      "cac:InvoiceLine",
      "cac:InvoiceLine",
    ]);
    expect(x.at("Invoice/cbc:CustomizationID")).toEqual(["urn:peppol:pint:billing-1@ae-1"]);
    expect(x.at("Invoice/cbc:ProfileExecutionID")).toEqual(["00000000"]);
    expect(x.at("Invoice/cbc:InvoiceTypeCode")).toEqual(["380"]);
    const sup = "Invoice/cac:AccountingSupplierParty/cac:Party";
    expect(x.at(`${sup}/cbc:EndpointID`)).toEqual(["1001234567"]);
    expect(x.attr(`${sup}/cbc:EndpointID`)).toEqual({ schemeID: "0235" });
    expect(x.at(`${sup}/cac:PartyTaxScheme/cbc:CompanyID`)).toEqual(["100123456700003"]);
    expect(x.at(`${sup}/cac:PostalAddress/cbc:CountrySubentity`)).toEqual(["Dubai"]);
    // text is escaped, and comes back as typed
    expect(x.at("Invoice/cac:AccountingCustomerParty/cac:Party/cac:PartyLegalEntity/cbc:RegistrationName").join("")).toBe("Al Noor <Trading> & Co");
    expect(x.at("Invoice/cac:PaymentMeans/cac:PayeeFinancialAccount/cbc:ID")).toEqual(["AE070331234567890123456"]);
    expect(x.at("Invoice/cac:TaxTotal/cbc:TaxAmount")).toEqual(["157.51"]);
    expect(x.at("Invoice/cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cbc:ID")).toEqual(["S", "O"]);
    // out of scope carries no rate, and says why
    expect(x.at("Invoice/cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cbc:Percent")).toEqual(["5"]);
    expect(x.at("Invoice/cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cbc:TaxExemptionReason")).toEqual(["Not subject to VAT"]);
    expect(x.at("Invoice/cac:LegalMonetaryTotal/cbc:LineExtensionAmount")).toEqual(["3200.19"]);
    expect(x.at("Invoice/cac:LegalMonetaryTotal/cbc:PayableAmount")).toEqual(["3357.70"]);
    const line = "Invoice/cac:InvoiceLine";
    expect(x.at(`${line}/cbc:InvoicedQuantity`)).toEqual(["2", "1.5", "1"]);
    expect(doc().lines.map((l) => unitCode(l.unit))).toEqual(["H87", "HUR", "C62"]);
    expect(x.at(`${line}/cac:Price/cbc:PriceAmount`)).toEqual(["1500.00", "100.125", "50.00"]);
    expect(x.at(`${line}/cac:TaxTotal/cbc:TaxAmount`)).toEqual(["150.00", "7.51", "0.00"]);
    expect(x.at(`${line}/cac:ItemPriceExtension/cbc:Amount`)).toEqual(["3150.00", "157.70", "50.00"]);
    // in a UBL item the description comes before the name
    const item = x.order.filter((p) => p.startsWith(`${line}/cac:Item/`) && p.split("/").length === 4).slice(0, 2);
    expect(item.map((p) => p.split("/").pop())).toEqual(["cbc:Description", "cbc:Name"]);
  });

  it("writes a credit note that names the invoice and the reason", () => {
    const x = parse(pintAeXml(doc({ type: "credit", number: "CN-0001", dueDate: null, invoice: { number: "INV-0001", issueDate: "2027-01-05" }, reason: "DL8.61.1.D", reasonNote: "one came back" }), () => "Dubai"));
    expect(x.order[0]).toBe("CreditNote");
    expect(x.at("CreditNote/cbc:CreditNoteTypeCode")).toEqual(["381"]);
    expect(x.at("CreditNote/cac:DiscrepancyResponse/cbc:ResponseCode")).toEqual(["DL8.61.1.D"]);
    expect(x.at("CreditNote/cac:BillingReference/cac:InvoiceDocumentReference/cbc:ID")).toEqual(["INV-0001"]);
    expect(x.at("CreditNote/cac:CreditNoteLine/cbc:CreditedQuantity")).toHaveLength(3);
    expect(x.order).not.toContain("CreditNote/cbc:DueDate");
  });

  it("lists what is missing, and nothing for a complete invoice", () => {
    expect(checkDoc(doc())).toEqual([{ level: "check", text: expect.stringMatching(/Line 3: the unit "none"/) }]);
    const bad = checkDoc(doc({ seller: { ...doc().seller, trn: "12345", iban: "" }, buyer: { ...doc().buyer, trn: "", city: "" }, total: 1 }));
    const texts = bad.filter((p) => p.level === "block").map((p) => p.text);
    expect(texts).toEqual([
      expect.stringMatching(/Our TRN is missing/),
      expect.stringMatching(/No IBAN/),
      expect.stringMatching(/customer has no TRN/),
      expect.stringMatching(/customer's city/),
      expect.stringMatching(/do not add up to the total/),
    ]);
    expect(checkDoc(doc({ type: "credit" })).map((p) => p.text)).toContain("Pick why the credit note is issued.");
  });

  it("sends exports to the export address and flags them", () => {
    const d = doc({ buyer: { name: "Nairobi Ltd", trn: "", street: "", city: "Nairobi", region: "", country: "KE" }, lines: doc().lines.map((l) => ({ ...l, code: "ZR", vat: 0 })) });
    expect(transactionFlags(d)).toBe("00000001");
    const x = parse(pintAeXml(d, (p) => p.region));
    expect(x.at("Invoice/cac:AccountingCustomerParty/cac:Party/cbc:EndpointID")).toEqual(["9900000099"]);
    expect(checkDoc(d).filter((p) => p.level === "block")).toEqual([expect.objectContaining({ text: expect.stringMatching(/VAT on the lines/) })]);
  });

  it("takes the TIN from the TRN and keeps the same UUID for the same document", async () => {
    expect(tinOf("100-1234-5670-0003")).toBe("1001234567");
    expect(tinOf("1234")).toBe("");
    const a = await stableUuid("1:inv5");
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await stableUuid("1:inv5")).toBe(a);
    expect(await stableUuid("2:inv5")).not.toBe(a);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("e-invoice of a real invoice and credit note (throwaway organisation)", () => {
  const tag = `ZZEIN${Date.now()}`;
  let invoiceId = 0;
  let E: typeof import("@/lib/tax/einvoice-ae-data");

  beforeAll(async () => {
    const { db, schema } = await import("@/db");
    const D = await import("drizzle-orm");
    const today = (await import("@/lib/dates")).dubaiToday();
    const orgId = (await createTestOrg({ name: tag }))[0].id;
    mockOrg.id = orgId;
    await (await import("@/lib/ledger/setup")).ledgerReady(orgId);
    await db.insert(schema.docSeries).values((["invoice", "receipt", "journal"] as const).map((key) => ({ key, prefix: `${key}-`, year: "none" as const, digits: 4, yearly: false })));
    const back = new Date(Date.parse(`${today}T00:00:00Z`) - 20 * 86_400_000).toISOString().slice(0, 10);
    await db.update(schema.accountingSettings).set({ cutoverDate: back, stockStart: back }).where(D.eq(schema.accountingSettings.organizationId, orgId));
    await db.insert(schema.settings).values({ key: "quote_trn", value: "100123456700003" }).onConflictDoUpdate({ target: [schema.settings.organizationId, schema.settings.key], set: { value: "100123456700003" } });
    const userId = (await db.insert(schema.users).values({ name: "acc", email: `${tag}@example.test`, passwordHash: "x", role: "accountant" }).returning({ id: schema.users.id }))[0].id;
    await db.insert(schema.attendancePunches).values({ userId, day: today });
    cookieValue = await new SignJWT({ name: "acc", email: `${tag}@example.test`, role: "accountant", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(userId)).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
    const companyId = (
      await db
        .insert(schema.contacts)
        .values({ name: `${tag} Buyer LLC`, nameNorm: `${tag.toLowerCase()}buyerllc`, taxNumber: "100765432100003", street: "Shop 3", area: "Al Nahda", city: "Sharjah", region: "sharjah", country: "AE" })
        .returning({ id: schema.contacts.id })
    )[0].id;
    const A = await import("@/app/(app)/invoices/actions");
    invoiceId = (await A.createInvoice({ companyId, issueDate: today, termsDays: 30, customerAddress: "Sharjah", vatPct: 5, lines: [{ description: "Laptop 14\n16 GB", lineKind: "product", qty: 2, unitPrice: 1500, unit: "pcs" }, { description: "Visa fee", lineKind: "service", qty: 1, unitPrice: 50, taxCode: "OS" }] })).id;
    const [l] = await db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, invoiceId)).orderBy(schema.invoiceItems.position);
    const N = await import("@/app/(app)/invoices/note-actions");
    await N.createCreditNote(invoiceId, { issueDate: today, reason: "one came back", lines: [{ itemId: l.id, qty: 1, unitPrice: 1500 }] });
    E = await import("@/lib/tax/einvoice-ae-data");
  });

  it("builds the invoice file from what was issued", async () => {
    expect(await E.einvoicingOn()).toBe(true);
    const e = (await E.einvoiceFor(invoiceId))!;
    const x = parse(e.xml);
    expect(x.at("Invoice/cac:AccountingCustomerParty/cac:Party/cbc:EndpointID")).toEqual(["1007654321"]);
    expect(x.at("Invoice/cac:AccountingCustomerParty/cac:Party/cac:PostalAddress/cbc:CountrySubentity")).toEqual(["Sharjah"]);
    expect(x.at("Invoice/cac:AccountingCustomerParty/cac:Party/cac:PostalAddress/cbc:StreetName")).toEqual(["Shop 3, Al Nahda"]);
    expect(x.at("Invoice/cac:TaxTotal/cbc:TaxAmount")).toEqual(["150.00"]);
    expect(x.at("Invoice/cac:LegalMonetaryTotal/cbc:PayableAmount")).toEqual(["3200.00"]);
    expect(x.at("Invoice/cac:InvoiceLine/cac:Item/cbc:Name")).toEqual(["Laptop 14", "Visa fee"]);
    expect(x.at("Invoice/cac:InvoiceLine/cac:Item/cac:ClassifiedTaxCategory/cbc:ID")).toEqual(["S", "O"]);
    // the test company has no address or bank on its papers: those are the only things to fix
    expect(e.problems.filter((p) => p.level === "block").map((p) => p.text)).toEqual([expect.stringMatching(/Our address/), expect.stringMatching(/No IBAN/)]);
    expect((await E.einvoiceFor(invoiceId))!.doc.uuid).toBe(e.doc.uuid);
  });

  it("builds the credit note file with the invoice it corrects and a reason to check", async () => {
    const inv = (await E.einvoiceFor(invoiceId))!;
    const { db, schema } = await import("@/db");
    const D = await import("drizzle-orm");
    const [cn] = await db.select().from(schema.creditNotes).where(D.eq(schema.creditNotes.invoiceId, invoiceId));
    const e = (await E.einvoiceFor(invoiceId, cn.id))!;
    const x = parse(e.xml);
    expect(x.at("CreditNote/cac:BillingReference/cac:InvoiceDocumentReference/cbc:ID")).toEqual([inv.doc.number]);
    expect(x.at("CreditNote/cac:DiscrepancyResponse/cbc:ResponseCode")).toEqual(["DL8.61.1.D"]);
    expect(x.at("CreditNote/cac:LegalMonetaryTotal/cbc:PayableAmount")).toEqual(["1575.00"]);
    expect(e.problems.some((p) => p.level === "check" && /Reason sent/.test(p.text))).toBe(true);
    expect(e.doc.uuid).not.toBe(inv.doc.uuid);
    expect(await E.einvoiceFor(invoiceId, cn.id + 999_999)).toBeNull();
  });

  it("lists our missing details and the customers to complete", async () => {
    const { db, schema } = await import("@/db");
    const today = (await import("@/lib/dates")).dubaiToday();
    const bare = (await db.insert(schema.contacts).values({ name: `${tag} Walk-in`, nameNorm: `${tag.toLowerCase()}walkin` }).returning({ id: schema.contacts.id }))[0].id;
    const A = await import("@/app/(app)/invoices/actions");
    await A.createInvoice({ companyId: bare, issueDate: today, termsDays: 0, customerAddress: "Walk-in counter", vatPct: 5, lines: [{ description: "Cable", lineKind: "product", qty: 1, unitPrice: 10 }] });
    const r = await E.einvoiceReadiness("2000-01-01");
    expect(r.seller.map((p) => p.text)).toEqual([expect.stringMatching(/Our address/), expect.stringMatching(/No IBAN/)]);
    expect(r.customers).toEqual([expect.objectContaining({ id: bare, invoices: 1, missing: ["TRN", "Street", "City", "Emirate"], abroad: false })]);
    expect([r.invoices, r.blocked]).toEqual([2, 1]);
  });

  it("keeps the grounds chosen on a credit note, refuses others, and marks a cancelled invoice", async () => {
    const { db, schema } = await import("@/db");
    const D = await import("drizzle-orm");
    const today = (await import("@/lib/dates")).dubaiToday();
    const A = await import("@/app/(app)/invoices/actions");
    const N = await import("@/app/(app)/invoices/note-actions");
    const [{ companyId }] = await db.select({ companyId: schema.invoices.companyId }).from(schema.invoices).where(D.eq(schema.invoices.id, invoiceId));
    const id = (await A.createInvoice({ companyId, issueDate: today, termsDays: 30, customerAddress: "Sharjah", vatPct: 5, lines: [{ description: "Licence", lineKind: "service", qty: 1, unitPrice: 400 }] })).id;
    const [l] = await db.select().from(schema.invoiceItems).where(D.eq(schema.invoiceItems.invoiceId, id));
    await expect(N.createCreditNote(id, { issueDate: today, reason: "wrong code", reasonCode: "XX", lines: [{ itemId: l.id, qty: 1, unitPrice: 100 }] })).rejects.toThrow(/Pick why/);
    await N.createCreditNote(id, { issueDate: today, reason: "VAT charged twice", reasonCode: "DL8.61.1.E", lines: [{ itemId: l.id, qty: 1, unitPrice: 100 }] });
    const [cn] = await db.select().from(schema.creditNotes).where(D.eq(schema.creditNotes.invoiceId, id));
    expect(cn.reasonCode).toBe("DL8.61.1.E");
    const e = (await E.einvoiceFor(id, cn.id))!;
    expect(parse(e.xml).at("CreditNote/cac:DiscrepancyResponse/cbc:ResponseCode")).toEqual(["DL8.61.1.E"]);
    expect(e.problems.some((p) => /Reason sent/.test(p.text))).toBe(false);
    // cancelling gives back the rest with its own note: the supply was cancelled
    await A.cancelInvoice(id, "customer cancelled");
    const notes = await db.select().from(schema.creditNotes).where(D.eq(schema.creditNotes.invoiceId, id)).orderBy(schema.creditNotes.id);
    expect(notes.map((n) => n.reasonCode)).toEqual(["DL8.61.1.E", "DL8.61.1.A"]);
  });
});
