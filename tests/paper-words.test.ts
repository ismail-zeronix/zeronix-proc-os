import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SalesDocument } from "@/components/sales-document";
import type { Book } from "@/lib/book";
import { currencyFormat } from "@/lib/currency";
import { arDay, type PaperLang, paperLang, SAYS, taxIdWords, termsWords, W } from "@/lib/paper-words";
import { invoicePaper } from "@/lib/papers";
import { TAX_REGIMES, regimeFor } from "@/lib/tax/regime";
import { amountInWordsAr } from "@/lib/words";

const AED = currencyFormat("AED");
const OMR = currencyFormat("OMR");

describe("amounts in Arabic words", () => {
  it.each([
    [1, "درهم إماراتي واحد"],
    [2, "درهمان إماراتيان"],
    [3, "ثلاثة دراهم إماراتية"],
    [10, "عشرة دراهم إماراتية"],
    [11, "أحد عشر درهماً إماراتياً"],
    [12, "اثنا عشر درهماً إماراتياً"],
    [20, "عشرون درهماً إماراتياً"],
    [100, "مائة درهم إماراتي"],
    [105, "مائة وخمسة دراهم إماراتية"],
    [200, "مائتا درهم إماراتي"],
    [1000, "ألف درهم إماراتي"],
    [2000, "ألفا درهم إماراتي"],
    [3000, "ثلاثة آلاف درهم إماراتي"],
    [11000, "أحد عشر ألف درهم إماراتي"],
    [11500, "أحد عشر ألفاً وخمسمائة درهم إماراتي"],
    [200000, "مائتا ألف درهم إماراتي"],
    [1000000, "مليون درهم إماراتي"],
    [1144.5, "ألف ومائة وأربعة وأربعون درهماً إماراتياً وخمسون فلساً"],
    [0.25, "خمسة وعشرون فلساً"],
    [0, "صفر درهم إماراتي"],
  ])("%s dirhams", (n, words) => expect(amountInWordsAr(n, AED)).toBe(`فقط ${words} لا غير`));

  it.each([
    [29111.25, "تسعة وعشرون ألفاً ومائة وأحد عشر ريالاً عمانياً ومائتان وخمسون بيسة"],
    // baisa is feminine
    [0.005, "خمس بيسات"],
    [1.001, "ريال عماني واحد وبيسة واحدة"],
    [4.021, "أربعة ريالات عمانية وإحدى وعشرون بيسة"],
    [0.515, "خمسمائة وخمس عشرة بيسة"],
  ])("%s rials", (n, words) => expect(amountInWordsAr(n, OMR)).toBe(`فقط ${words} لا غير`));
});

describe("the words on papers", () => {
  it("has every word in both languages", () => {
    for (const [k, w] of Object.entries(W)) {
      expect(w.en.trim(), k).not.toBe("");
      expect(w.ar, k).toMatch(/[؀-ۿ]/);
    }
    for (const t of TAX_REGIMES) for (const c of regimeFor(t).codes) expect(c.labelAr, `${t} ${c.code}`).toMatch(/[؀-ۿ]/);
  });

  it("writes days and terms as they are said", () => {
    expect(arDay("2026-12-19")).toBe("19 ديسمبر 2026");
    expect([1, 2, 7, 30, 100].map((d) => termsWords(d).ar)).toEqual(["آجل يوم واحد", "آجل يومان", "آجل 7 أيام", "آجل 30 يوماً", "آجل 100 يوم"]);
    expect(SAYS.payBy("2027-01-18", "INV-1").ar).toContain("18 يناير 2027");
  });

  it("calls the tax number what its own country calls it", () => {
    expect(taxIdWords("AE")).toEqual({ en: "TRN", ar: "رقم التسجيل الضريبي" });
    expect(taxIdWords("OM").en).toBe("VATIN");
    expect(taxIdWords("IN")).toBe(W.taxNumber);
  });

  it("takes the first language named: asked for, the customer's, the company's", () => {
    expect(paperLang(undefined, "", "both")).toBe("both");
    expect(paperLang("ar", "en")).toBe("ar");
    expect(paperLang("xx", undefined)).toBe("en");
  });
});

describe("a paper in each language", () => {
  const book: Book = { ...AED, tax: "AE_VAT", vatFrom: "2020-01-01", country: "AE" };
  const brand = { company: "Gulf Trading LLC", companyAr: "الخليج للتجارة", tagline: "", address: "Dubai", addressAr: "دبي", website: "", mainPhone: "+971 4 000 0000", color: "#2a78d6", trn: "100000000000003", book, logoSrc: null };
  const d = invoicePaper(
    { number: "INV-7", issueDate: "2026-12-19", supplyDate: "2026-12-19", termsDays: 30, customerRef: "PO-1", customer: { name: "Sample LLC", nameAr: "شركة العينة", address: "", phone: "", trn: "100000000000011" }, lines: [{ id: 1, description: "Widget", qty: 2, unitPrice: 50, taxCode: "SR" }, { id: 2, description: "Rent", qty: 1, unitPrice: 10, taxCode: "EX" }], vatPct: 5, subtotal: 110, vatAmount: 5, total: 115, bank: { name: "ENBD", accountName: "A", accountNumber: "1", iban: "AE1", swift: "S" }, preparedBy: "Sara" },
    book,
  );
  const draw = (lang: PaperLang) => renderToStaticMarkup(createElement(SalesDocument, { d, brand: { ...brand, lang } }));
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replaceAll("&amp;", "&");

  it("in Arabic: from the right, and no English words of ours left", () => {
    const html = draw("ar");
    expect(html).toContain('dir="rtl"');
    const t = text(html);
    for (const w of ["فاتورة ضريبية", "شركة العينة", "الخليج للتجارة", "19 ديسمبر 2026", "رقم التسجيل الضريبي", "مائة وخمسة عشر درهماً إماراتياً", "معفى"]) expect(t).toContain(w);
    for (const w of Object.values(W)) if (/^[A-Z][a-z]{3,}/.test(w.en)) expect(t, w.en).not.toContain(w.en);
    expect(t).not.toMatch(/Please|Dirhams|December|credit/);
  });

  it("in both: the English and the Arabic of each word", () => {
    const t = text(draw("both"));
    for (const w of [W.taxInvoice, W.invoiceDate, W.dueDate, W.item, W.total, W.bankTransfer]) {
      expect(t).toContain(w.en);
      expect(t).toContain(w.ar);
    }
    expect(t).toContain("One Hundred Fifteen");
    expect(t).toContain("مائة وخمسة عشر درهماً إماراتياً");
  });

  it("in English: no Arabic at all, as before", () => expect(draw("en")).not.toMatch(/[؀-ۿ]/));
});
