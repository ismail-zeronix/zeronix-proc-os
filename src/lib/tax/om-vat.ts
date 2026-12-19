/**
 * Oman VAT (Royal Decree 121/2020, in force since 16 April 2021), filed with the Oman Tax Authority. Codes and the return
 * boxes they feed (layout as published guides show the OTA form; an accountant must confirm it before a real filing):
 *   SR standard 5%          sales 1a, purchases 6a
 *   ZR zero-rated 0%        sales 1b (basic food, health, education, local zero-rated supplies)
 *   EX exempt               sales 1c
 *   XP export 0%            sales 3a (goods and services leaving Oman)
 *   RC reverse charge 5%    services and goods bought from abroad: VAT due 2b, recovered 6a
 *   IP import, postponed 5% goods imported with postponed payment: VAT due 4a, recovered 6b
 *   IC import, paid at customs 5%  VAT paid at the border on goods imported: recovered 6b
 *   FA fixed asset 5%       equipment, vehicles, furniture bought to keep: recovered 6c
 *   OS out of scope         not reported (government fees, salaries)
 * Oman rounds VAT on each line, to the baisa, so each line's VAT is worked out on its own and the lines added up.
 */
import { pctOf, sumMinor } from "@/lib/money";
import type { TaxByCode, TaxCodeDef, TaxLineInput, TaxRegime, TaxResult } from "./regime";

const VAT = [{ key: "vat", label: "VAT", share: 1 }];

const CODES: readonly TaxCodeDef[] = [
  { code: "SR", label: "Standard 5%", labelAr: "النسبة الأساسية 5%", hint: "Most sales and purchases in Oman", ratePct: 5, selfAssessed: false, boxes: { sale: ["1a"], purchase: ["6a"] }, components: VAT },
  { code: "ZR", label: "Zero-rated 0%", labelAr: "نسبة الصفر 0%", hint: "Basic food items, health care, education and other zero-rated supplies in Oman", ratePct: 0, selfAssessed: false, boxes: { sale: ["1b"], purchase: [] }, components: VAT },
  { code: "EX", label: "Exempt", labelAr: "معفى من الضريبة", hint: "Financial services, residential rent, bare land, local passenger transport", ratePct: 0, selfAssessed: false, boxes: { sale: ["1c"], purchase: [] }, components: VAT },
  { code: "XP", label: "Export 0%", labelAr: "تصدير 0%", hint: "Goods and services sold to customers outside Oman", ratePct: 0, selfAssessed: false, boxes: { sale: ["3a"], purchase: [] }, components: VAT },
  { code: "RC", label: "Reverse charge 5%", labelAr: "الاحتساب العكسي 5%", hint: "Services or goods bought from abroad (software, cloud, ads): we account for the VAT", ratePct: 5, selfAssessed: true, boxes: { sale: [], purchase: ["2b"] }, components: VAT },
  { code: "IP", label: "Import, postponed 5%", labelAr: "استيراد مؤجل الضريبة 5%", hint: "Goods imported with postponed VAT payment: we account for the VAT on the return", ratePct: 5, selfAssessed: true, boxes: { sale: [], purchase: ["4a", "4b"] }, components: VAT },
  { code: "IC", label: "Import, VAT paid at customs 5%", labelAr: "استيراد مدفوع الضريبة 5%", hint: "The VAT paid at the border on goods imported, as on the customs bill", ratePct: 5, selfAssessed: false, boxes: { sale: [], purchase: ["4b"] }, components: VAT },
  { code: "FA", label: "Fixed asset 5%", labelAr: "أصل ثابت 5%", hint: "Equipment, vehicles or furniture bought to keep, not to sell", ratePct: 5, selfAssessed: false, boxes: { sale: [], purchase: ["6c"] }, components: VAT },
  { code: "OS", label: "Out of scope", labelAr: "خارج نطاق الضريبة", hint: "No VAT and not on the return: government fees, fines, salaries", ratePct: 0, selfAssessed: false, boxes: { sale: [], purchase: [] }, components: VAT },
];

const byCode = new Map(CODES.map((c) => [c.code, c]));

export const omVat: TaxRegime = {
  key: "OM_VAT",
  label: "Oman VAT",
  taxName: "VAT",
  taxIdLabel: "VATIN",
  codes: CODES,
  salesCodes: ["SR", "ZR", "EX", "XP", "OS"],
  purchaseCodes: ["SR", "ZR", "EX", "RC", "IP", "IC", "FA", "OS"],
  authority: "Oman Tax Authority",
  returnName: "VAT return",
  returnDays: 30,
  // the boxes come from published guides, not the authority's own text: a person checks them before the first filing

  code(code) {
    const c = byCode.get(code);
    if (!c) throw new Error(`Unknown VAT code "${code}"`);
    return c;
  },

  codeForRate(ratePct) {
    return ratePct > 0 ? "SR" : "ZR";
  },

  /** OM followed by ten digits (OM1100012345); spaces and dashes are ignored. */
  validateTaxId(id) {
    const t = id.replace(/[\s-]/g, "").toUpperCase();
    return !t || /^OM\d{10}$/.test(t) ? null : `VATIN "${id}" should be OM followed by 10 digits.`;
  },

  compute(lines: readonly TaxLineInput[]): TaxResult {
    const groups = new Map<string, { net: number; vat: number }>();
    for (const l of lines) {
      if (!Number.isInteger(l.net)) throw new Error("Line amounts must be in minor units");
      const def = omVat.code(l.code);
      const g = groups.get(l.code) ?? { net: 0, vat: 0 };
      // each line rounded to the baisa, then added up
      groups.set(l.code, { net: g.net + l.net, vat: g.vat + pctOf(l.net, def.ratePct) });
    }
    const out: TaxByCode[] = [...groups].map(([code, g]) => {
      const def = omVat.code(code);
      const tax = def.selfAssessed ? 0 : g.vat;
      const selfAssessed = def.selfAssessed ? g.vat : 0;
      return { code, net: g.net, tax, selfAssessed, components: [{ key: "vat", amount: tax + selfAssessed }] };
    });
    const net = sumMinor(out.map((g) => g.net));
    const tax = sumMinor(out.map((g) => g.tax));
    return { net, tax, total: net + tax, selfAssessed: sumMinor(out.map((g) => g.selfAssessed)), byCode: out };
  },
};
