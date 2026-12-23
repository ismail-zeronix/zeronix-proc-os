/**
 * UAE electronic invoice (Peppol PINT AE, UBL 2.1): the file an accredited service provider (ASP) sends to the buyer's
 * provider and reports to the FTA. The mandate starts 1 January 2027 for businesses with AED 50M revenue or more (ASP
 * appointed by 31 October 2026) and 1 July 2027 for the rest (ASP by 31 March 2027).
 *
 * This builds the file and lists what a document still lacks; sending it is the ASP's job and is not done here.
 *
 * Followed (docs.peppol.eu/poac/ae, PINT AE v1.0.4, July 2026):
 *   CustomizationID urn:peppol:pint:billing-1@ae-1, ProfileID urn:peppol:bis:billing
 *   ProfileExecutionID (BTAE-02): eight 0/1 flags (free zone, deemed supply, margin scheme, summary, continuous,
 *     disclosed agent, e-commerce, exports)
 *   UUID (BTAE-07), type codes 380 invoice / 381 credit note
 *   endpoint: scheme 0235 + TIN, the first ten digits of the 15-digit TRN; the full TRN goes in PartyTaxScheme
 *   tax categories S (standard), Z (zero), E (exempt), O (out of scope); a category with no rate charges nothing
 *   line VAT (BTAE-08) and line amount with VAT (BTAE-10) in AED; Item/Description is required (IBT-154)
 *   credit note: DiscrepancyResponse/ResponseCode (BTAE-03, reasons of Article 61(1) of Decree-Law 8 of 2017, or VD)
 *     and BillingReference to the invoice it corrects
 * Still to confirm with the ASP the company picks: the reason code values (no official list is published yet), the
 * emirate spelling in CountrySubentity, and the line VAT paths. Element order follows the UBL 2.1 schema.
 */

export const PINT_AE = {
  customization: "urn:peppol:pint:billing-1@ae-1",
  profile: "urn:peppol:bis:billing",
  endpointScheme: "0235",
  /** Buyers outside UAE e-invoicing (exports to receivers with no Peppol ID): the predefined endpoint. */
  exportEndpoint: "9900000099",
} as const;

/** When e-invoicing becomes compulsory (Ministry of Finance decisions of 2025; check the current dates before relying on them). */
export const EINVOICE_PHASES = [
  { who: "Businesses with revenue of AED 50 million or more", provider: "2026-10-31", live: "2027-01-01" },
  { who: "All other businesses", provider: "2027-03-31", live: "2027-07-01" },
  { who: "Government entities", provider: null, live: "2027-10-01" },
] as const;

export const EINVOICE_WORDS = {
  title: "E-invoicing (UAE)",
  intro:
    "From the dates below, sales to VAT-registered businesses in the UAE go as electronic invoices through an accredited service provider (ASP), who also reports them to the FTA. Here you see what your invoices still lack, and you can download the file each invoice makes. Choosing and connecting a provider comes later.",
} as const;

/** Credit note reasons (BTAE-03): Article 61(1)(a)-(e) of Federal Decree-Law No. 8 of 2017, and volume discounts. */
export const CREDIT_REASONS = [
  { code: "DL8.61.1.A", label: "The supply was cancelled" },
  { code: "DL8.61.1.B", label: "The nature of the supply changed, so its tax treatment changed" },
  { code: "DL8.61.1.C", label: "The agreed price changed (a discount, bad debt relief)" },
  { code: "DL8.61.1.D", label: "Goods or services came back, and their price is returned" },
  { code: "DL8.61.1.E", label: "Tax was charged in error" },
  { code: "VD", label: "Volume discount" },
] as const;
export type CreditReason = (typeof CREDIT_REASONS)[number]["code"];

export interface EParty {
  /** Legal name, as registered. */
  name: string;
  trn: string;
  street: string;
  city: string;
  /** Emirate (or the region of another country). */
  region: string;
  /** ISO code; "" = not known. */
  country: string;
}

export interface ELine {
  name: string;
  description: string;
  sku: string;
  qty: number;
  unit: string;
  kind: "product" | "service";
  unitPrice: number;
  /** qty × price, rounded. */
  net: number;
  /** The line's share of the document VAT. */
  vat: number;
  /** Our VAT code: SR, ZR, EX, OS. */
  code: string;
}

export interface EDoc {
  type: "invoice" | "credit";
  number: string;
  uuid: string;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  /** The customer's order or reference (BuyerReference). */
  buyerRef: string;
  seller: EParty & { iban: string; bankName: string };
  buyer: EParty;
  lines: ELine[];
  /** One part per VAT code. */
  parts: { code: string; net: number; tax: number }[];
  subtotal: number;
  vat: number;
  total: number;
  /** Credit note: the invoice it corrects and why. */
  invoice?: { number: string; issueDate: string };
  reason?: CreditReason;
  reasonNote?: string;
}

export interface Problem {
  /** block: the file would be refused; check: it may pass, but someone should look. */
  level: "block" | "check";
  text: string;
}

const CATEGORY: Record<string, { id: "S" | "Z" | "E" | "O"; pct: number | null; why?: string }> = {
  SR: { id: "S", pct: 5 },
  ZR: { id: "Z", pct: 0 },
  EX: { id: "E", pct: 0, why: "Exempt supply" },
  OS: { id: "O", pct: null, why: "Not subject to VAT" },
};

/** UN/ECE Recommendation 20/21 codes for our units; anything else is "one" (C62). */
const UNIT: Record<string, string> = {
  pcs: "H87",
  box: "XBX",
  set: "SET",
  pack: "XPK",
  m: "MTR",
  roll: "XRO",
  lot: "LO",
  job: "E48",
  hour: "HUR",
  day: "DAY",
  visit: "E48",
  month: "MON",
  year: "ANN",
  // units companies add for themselves (lib/item-units.ts)
  nos: "H87",
  piece: "H87",
  each: "H87",
  unit: "H87",
  carton: "XCT",
  ctn: "XCT",
  dozen: "DZN",
  pair: "PR",
  kit: "KT",
  pallet: "XPX",
  bag: "XBG",
  bottle: "XBO",
  can: "XCA",
  drum: "XDR",
  kg: "KGM",
  g: "GRM",
  ton: "TNE",
  l: "LTR",
  litre: "LTR",
  liter: "LTR",
  sqm: "MTK",
  m2: "MTK",
  week: "WEE",
};
export const unitCode = (unit: string) => UNIT[unit.trim().toLowerCase()] ?? "C62";

const digits = (s: string) => s.replace(/\D/g, "");
/** The Peppol address of a UAE business: the first ten digits of its TRN (its TIN). */
export const tinOf = (trn: string) => {
  const d = digits(trn);
  return d.length === 15 ? d.slice(0, 10) : "";
};

const abroad = (p: EParty) => !!p.country && p.country !== "AE"; // country-ok

const needer = (out: Problem[]) => (ok: unknown, text: string, level: Problem["level"] = "block") => {
  if (!ok) out.push({ level, text });
};

/** What our own details lack for every e-invoice. */
export function checkSeller(s: EDoc["seller"]): Problem[] {
  const out: Problem[] = [];
  const need = needer(out);
  need(tinOf(s.trn), "Our TRN is missing or not 15 digits (Settings › Company).");
  need(s.name, "Our legal name is missing (Settings › Company).");
  need(s.street, "Our address is missing (Settings › Company).");
  need(s.region, "Our emirate is missing (Settings › Company).");
  need(s.iban, "No IBAN on the bank account printed on papers: the payment means needs one (Settings › Bank accounts).");
  return out;
}

/** What a customer's details lack. Short words for a list of customers when `short`. */
export function checkBuyer(b: EParty, short = false): Problem[] {
  const out: Problem[] = [];
  const need = needer(out);
  if (abroad(b)) {
    need(false, short ? "Abroad: export address" : "The customer is outside the UAE: the file goes to the export address (0235:9900000099). Check with your provider.", "check");
    return out;
  }
  need(tinOf(b.trn), short ? "TRN" : "The customer has no TRN, or it is not 15 digits. E-invoicing covers sales to VAT-registered businesses; without a TRN this sale is not sent.");
  need(b.street, short ? "Street" : "The customer's street address is missing.");
  need(b.city, short ? "City" : "The customer's city is missing.");
  need(b.region, short ? "Emirate" : "The customer's emirate is missing.");
  return out;
}

/** What stops this document from being a valid e-invoice, or needs a look. Empty: ready. */
export function checkDoc(d: EDoc): Problem[] {
  const out: Problem[] = [];
  const need = needer(out);
  need(d.currency, "The document has no currency.");
  out.push(...checkSeller(d.seller), ...checkBuyer(d.buyer));
  need(d.lines.length, "The document has no lines.");
  const codes = new Set(d.lines.map((l) => l.code));
  for (const c of codes) need(CATEGORY[c], `VAT code ${c} cannot be used on a sales e-invoice.`);
  d.lines.forEach((l, i) => {
    need(l.name.trim(), `Line ${i + 1} has no description.`);
    need(l.qty > 0, `Line ${i + 1}: the quantity must be more than 0.`);
    need(l.unitPrice >= 0, `Line ${i + 1}: the price cannot be negative. Give money back with a credit note.`);
    if (!UNIT[l.unit.trim().toLowerCase()]) need(false, `Line ${i + 1}: the unit "${l.unit || "none"}" is sent as "one" (C62).`, "check");
  });
  const sum = (ns: number[]) => Math.round(ns.reduce((s, n) => s + n, 0) * 100) / 100;
  need(sum(d.lines.map((l) => l.net)) === sum([d.subtotal]), "The lines do not add up to the subtotal.");
  need(sum([d.subtotal, d.vat]) === sum([d.total]), "Subtotal and VAT do not add up to the total.");
  need(sum(d.lines.map((l) => l.vat)) === sum([d.vat]) && sum(d.parts.map((p) => p.tax)) === sum([d.vat]), "The VAT on the lines does not add up to the VAT total.");
  if (d.type === "credit") {
    need(d.reason, "Pick why the credit note is issued.");
    need(d.reason === "VD" || d.invoice?.number, "The credit note does not name the invoice it corrects.");
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const amt = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
/** Prices and quantities keep up to three decimals and lose trailing zeros (at least two on prices). */
const num = (n: number, minDp: number) => {
  const s = (Math.round(n * 1000) / 1000).toFixed(3).replace(/0+$/, "");
  const [i, f = ""] = s.split(".");
  return f.length >= minDp ? (f ? `${i}.${f}` : i) : `${i}.${f.padEnd(minDp, "0")}`;
};

/** The eight BTAE-02 flags. Only exports are known here: the others (free zone, deemed supply...) are not tracked. */
export const transactionFlags = (d: EDoc) => `0000000${abroad(d.buyer) && d.lines.every((l) => l.code === "ZR") ? 1 : 0}`;

function partyXml(tag: string, p: EParty, regionName: string): string {
  const tin = tinOf(p.trn);
  const endpoint = abroad(p) && !tin ? PINT_AE.exportEndpoint : tin;
  const trn = digits(p.trn);
  return [
    `<cac:${tag}><cac:Party>`,
    `<cbc:EndpointID schemeID="${PINT_AE.endpointScheme}">${esc(endpoint)}</cbc:EndpointID>`,
    `<cac:PartyName><cbc:Name>${esc(p.name)}</cbc:Name></cac:PartyName>`,
    `<cac:PostalAddress>`,
    p.street ? `<cbc:StreetName>${esc(p.street)}</cbc:StreetName>` : "",
    p.city ? `<cbc:CityName>${esc(p.city)}</cbc:CityName>` : "",
    regionName ? `<cbc:CountrySubentity>${esc(regionName)}</cbc:CountrySubentity>` : "",
    `<cac:Country><cbc:IdentificationCode>${esc(p.country || "AE")}</cbc:IdentificationCode></cac:Country>`, // country-ok
    `</cac:PostalAddress>`,
    trn ? `<cac:PartyTaxScheme><cbc:CompanyID>${esc(trn)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "",
    `<cac:PartyLegalEntity><cbc:RegistrationName>${esc(p.name)}</cbc:RegistrationName></cac:PartyLegalEntity>`,
    `</cac:Party></cac:${tag}>`,
  ].join("");
}

function categoryXml(tag: "TaxCategory" | "ClassifiedTaxCategory", code: string): string {
  const c = CATEGORY[code] ?? CATEGORY.SR;
  return [
    `<cac:${tag}><cbc:ID>${c.id}</cbc:ID>`,
    c.pct == null ? "" : `<cbc:Percent>${c.pct}</cbc:Percent>`,
    c.why ? `<cbc:TaxExemptionReason>${c.why}</cbc:TaxExemptionReason>` : "",
    `<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:${tag}>`,
  ].join("");
}

/**
 * The UBL file. `regions` turns a stored region into the name printed (dubai → Dubai). Amounts are in the document's
 * currency; a document in another currency would also need its VAT in AED (TaxCurrencyCode), which is not done yet:
 * every company keeps its books in one currency.
 */
export function pintAeXml(d: EDoc, regions: (p: EParty) => string): string {
  const credit = d.type === "credit";
  const root = credit ? "CreditNote" : "Invoice";
  const cur = esc(d.currency);
  const money = (tag: string, n: number, c = cur) => `<cbc:${tag} currencyID="${c}">${amt(n)}</cbc:${tag}>`;
  const lineTag = credit ? "CreditNoteLine" : "InvoiceLine";
  const qtyTag = credit ? "CreditedQuantity" : "InvoicedQuantity";
  const lines = d.lines.map((l, i) => {
    const unit = unitCode(l.unit);
    return [
      `<cac:${lineTag}><cbc:ID>${i + 1}</cbc:ID>`,
      `<cbc:${qtyTag} unitCode="${unit}">${num(l.qty, 0)}</cbc:${qtyTag}>`,
      money("LineExtensionAmount", l.net),
      `<cac:TaxTotal>${money("TaxAmount", l.vat, "AED")}</cac:TaxTotal>`, // country-ok
      `<cac:Item><cbc:Description>${esc(l.description || l.name)}</cbc:Description><cbc:Name>${esc(l.name)}</cbc:Name>`,
      l.sku ? `<cac:SellersItemIdentification><cbc:ID>${esc(l.sku)}</cbc:ID></cac:SellersItemIdentification>` : "",
      categoryXml("ClassifiedTaxCategory", l.code),
      `</cac:Item>`,
      `<cac:Price><cbc:PriceAmount currencyID="${cur}">${num(l.unitPrice, 2)}</cbc:PriceAmount><cbc:BaseQuantity unitCode="${unit}">1</cbc:BaseQuantity></cac:Price>`,
      `<cac:ItemPriceExtension>${money("Amount", l.net + l.vat, "AED")}</cac:ItemPriceExtension>`, // country-ok
      `</cac:${lineTag}>`,
    ].join("");
  });
  const head = [
    `<cbc:CustomizationID>${PINT_AE.customization}</cbc:CustomizationID>`,
    `<cbc:ProfileID>${PINT_AE.profile}</cbc:ProfileID>`,
    `<cbc:ProfileExecutionID>${transactionFlags(d)}</cbc:ProfileExecutionID>`,
    `<cbc:ID>${esc(d.number)}</cbc:ID>`,
    `<cbc:UUID>${esc(d.uuid)}</cbc:UUID>`,
    `<cbc:IssueDate>${d.issueDate}</cbc:IssueDate>`,
    // UBL 2.1 has a header due date on invoices only; a credit note gives it with the payment means
    !credit && d.dueDate ? `<cbc:DueDate>${d.dueDate}</cbc:DueDate>` : "",
    credit ? `<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>` : `<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>`,
    credit && d.reasonNote ? `<cbc:Note>${esc(d.reasonNote)}</cbc:Note>` : "",
    `<cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>`,
    d.buyerRef ? `<cbc:BuyerReference>${esc(d.buyerRef)}</cbc:BuyerReference>` : "",
    credit && d.reason ? `<cac:DiscrepancyResponse><cbc:ResponseCode>${esc(d.reason)}</cbc:ResponseCode></cac:DiscrepancyResponse>` : "",
    credit && d.invoice
      ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${esc(d.invoice.number)}</cbc:ID><cbc:IssueDate>${d.invoice.issueDate}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>`
      : "",
  ];
  const pay = [
    `<cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>`,
    credit && d.dueDate ? `<cbc:PaymentDueDate>${d.dueDate}</cbc:PaymentDueDate>` : "",
    d.seller.iban ? `<cac:PayeeFinancialAccount><cbc:ID>${esc(d.seller.iban.replace(/\s/g, ""))}</cbc:ID>${d.seller.bankName ? `<cbc:Name>${esc(d.seller.bankName)}</cbc:Name>` : ""}</cac:PayeeFinancialAccount>` : "",
    `</cac:PaymentMeans>`,
  ];
  const tax = [
    `<cac:TaxTotal>`,
    money("TaxAmount", d.vat),
    ...d.parts.map((p) => `<cac:TaxSubtotal>${money("TaxableAmount", p.net)}${money("TaxAmount", p.tax)}${categoryXml("TaxCategory", p.code)}</cac:TaxSubtotal>`),
    `</cac:TaxTotal>`,
  ];
  const totals = [
    `<cac:LegalMonetaryTotal>`,
    money("LineExtensionAmount", d.lines.reduce((s, l) => s + l.net, 0)),
    money("TaxExclusiveAmount", d.subtotal),
    money("TaxInclusiveAmount", d.total),
    money("PayableAmount", d.total),
    `</cac:LegalMonetaryTotal>`,
  ];
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">`,
    ...head.filter(Boolean),
    partyXml("AccountingSupplierParty", d.seller, regions(d.seller)),
    partyXml("AccountingCustomerParty", d.buyer, regions(d.buyer)),
    pay.join(""),
    tax.join(""),
    totals.join(""),
    ...lines,
    `</${root}>`,
    "",
  ].join("\n");
}

/** A UUID that stays the same for the same document, so a file downloaded twice is the same file. */
export async function stableUuid(key: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  const h = createHash("sha1").update(`zidran-einvoice:${key}`).digest("hex");
  const v = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${v}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
