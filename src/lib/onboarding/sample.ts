/** The sample invoice beside the set-up wizard: made-up lines of the chosen business, with the company's own details and tax. */
import type { QuoteBrand } from "@/components/doc-parts";
import type { SalesDocData } from "@/components/sales-document";
import type { Book } from "@/lib/book";
import { countryPack, type CountryCode } from "@/lib/countries";
import { formatNumber } from "@/lib/doc-number-format";
import { PRESETS, withAccent } from "@/lib/doc-style";
import { industryByKey } from "@/lib/industries";
import { roundMoney } from "@/lib/money";
import { termsWords, W } from "@/lib/paper-words";
import { addDays } from "@/lib/quotation";
import { NO_VAT } from "@/lib/tax/doc-tax";
import { regimeFor } from "@/lib/tax/regime";
import { cleanIban, cleanTaxId, fiscalYear, numberFormat, registered, type SetupDraft, type SetupFacts } from "./draft";

type Line = { description: string; qty: number; unitPrice: number };
const GOODS: Line[] = [
  { description: "Sample product, large", qty: 10, unitPrice: 45 },
  { description: "Sample product, small", qty: 25, unitPrice: 18.5 },
  { description: "Delivery", qty: 1, unitPrice: 60 },
];
const SERVICES: Line[] = [
  { description: "Site visit and report", qty: 1, unitPrice: 350 },
  { description: "Work on site, per day", qty: 4, unitPrice: 275 },
];
const LINES: Record<string, Line[]> = {
  it_trading: [
    { description: 'Laptop, 14" screen, 16 GB RAM, 512 GB SSD', qty: 2, unitPrice: 395 },
    { description: 'Monitor, 24"', qty: 2, unitPrice: 72.5 },
    { description: "Set-up on site", qty: 1, unitPrice: 75 },
  ],
  building_materials: [
    { description: "Cement, 50 kg bag", qty: 120, unitPrice: 1.85 },
    { description: "Steel bar 12 mm, 12 m length", qty: 40, unitPrice: 4.75 },
    { description: "Delivery to site", qty: 1, unitPrice: 25 },
  ],
};

export function sampleInvoice(d: SetupDraft, f: SetupFacts): { data: SalesDocData; brand: QuoteBrand } {
  const vat = registered(d);
  const book: Book = { code: f.currency.code, decimals: f.currency.decimals, tax: f.tax, country: f.country as CountryCode, vatFrom: vat ? d.vatFrom || f.today : null };
  const lines = LINES[d.industry] ?? (industryByKey(d.industry)?.features.includes("stock") === false ? SERVICES : GOODS);
  const subtotal = roundMoney(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0), book.decimals);
  const rate = vat ? regimeFor(f.tax).code("SR").ratePct : 0;
  const vatAmount = roundMoney((subtotal * rate) / 100, book.decimals);
  const n = numberFormat(d, "invoice", f);
  const iban = cleanIban(d.iban);
  const company = d.legalName || "Your company";
  return {
    data: {
      title: vat ? W.taxInvoice : W.invoice,
      number: formatNumber(n, fiscalYear(d, f.today), Number.isInteger(n.next) && n.next > 0 ? n.next : 1),
      meta: [
        [W.invoiceDate, { day: f.today }],
        [W.dueDate, { day: addDays(f.today, 30) }],
        [W.terms, termsWords(30)],
      ],
      to: { name: "Sample Customer LLC", nameAr: "شركة العميل النموذجي ش.م.م", lines: [countryPack(f.country).regions[0].name] },
      items: lines.map((l, id) => ({ id, ...l, taxCode: vat ? "SR" : NO_VAT })),
      showPrices: true,
      vatPerLine: vat,
      vatPct: rate,
      subtotal,
      vatAmount,
      total: roundMoney(subtotal + vatAmount, book.decimals),
      noVat: !vat,
      amountInWords: true,
      bank: iban || d.accountNumber ? { name: d.bankName, accountName: company, accountNumber: d.accountNumber, iban, swift: d.swift } : null,
    },
    brand: {
      company,
      tagline: "",
      address: d.address,
      website: d.website,
      mainPhone: d.phone,
      color: d.color,
      trn: vat ? cleanTaxId(d.trn) : "",
      book,
      logoSrc: null,
      style: withAccent(PRESETS[d.preset], d.color),
      lang: d.lang,
      companyAr: d.legalNameAr,
      addressAr: d.addressAr,
    },
  };
}
