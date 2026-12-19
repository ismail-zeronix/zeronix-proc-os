import { describe, expect, it } from "vitest";
import { COUNTRIES, countryPack, regionOf } from "@/lib/countries";
import { coaTemplate } from "@/lib/ledger/coa-templates";
import { billLines } from "@/lib/ledger/rules";
import { journalProblem } from "@/lib/ledger/journal";
import { docTax, purchaseCodes, salesCodes } from "@/lib/tax/doc-tax";
import { buildOmReturn } from "@/lib/tax/om-return";
import { omVat } from "@/lib/tax/om-vat";
import { buildReturn, regimeFor, TAX_REGIMES } from "@/lib/tax/regime";

const OM = { code: "OMR", decimals: 3, vatFrom: "2018-01-01", tax: "OM_VAT", country: "OM" } as const;

describe("country packs", () => {
  it("give each country its currency, tax and regions, and every regime has a chart of accounts for all its codes", () => {
    for (const c of COUNTRIES) {
      const regime = regimeFor(c.tax);
      expect(c.regions.length).toBeGreaterThan(0);
      const t = coaTemplate(c.coaTemplate);
      for (const code of regime.codes) expect(t.taxAccounts[code.code], `${c.code} ${code.code}`).toBeDefined();
      for (const code of [...regime.salesCodes, ...regime.purchaseCodes]) expect(regime.codes.some((x) => x.code === code)).toBe(true);
    }
    expect(TAX_REGIMES).toEqual(["AE_VAT", "OM_VAT"]);
    expect(countryPack("OM")).toMatchObject({ currency: "OMR", tax: "OM_VAT", timezone: "Asia/Muscat", taxIdLabel: "VATIN" });
    expect(countryPack("OM").regions).toHaveLength(11);
    expect(regionOf(countryPack("OM"), "North Al Batinah")?.key).toBe("north_al_batinah");
    expect(regionOf(countryPack("AE"), "dubai")?.name).toBe("Dubai");
    expect(() => countryPack("SA")).toThrow(/No country pack/);
  });
});

describe("Oman VAT", () => {
  it("checks the VATIN", () => {
    expect(omVat.validateTaxId("OM1100012345")).toBeNull();
    expect(omVat.validateTaxId("om 1100-012345")).toBeNull();
    expect(omVat.validateTaxId("")).toBeNull();
    expect(omVat.validateTaxId("100000000000003")).toMatch(/OM followed by 10 digits/);
  });

  it("rounds VAT on each line, to the baisa", () => {
    // three lines of 0.010: 5% is 0.0005 each, rounded up to 0.001 per line (0.003), not 0.0015 → 0.002 on the total
    const d = docTax([{ net: 0.01, code: "SR" }, { net: 0.01, code: "SR" }, { net: 0.01, code: "SR" }], OM);
    expect(d).toMatchObject({ subtotal: 0.03, vat: 0.003, total: 0.033 });
  });

  it("offers its own codes on sales and purchases", () => {
    expect(salesCodes(OM)).toEqual(["SR", "ZR", "EX", "XP", "OS"]);
    expect(purchaseCodes(OM)).toContain("IP");
    const t = docTax([{ net: 100, code: "IP" }, { net: 50, code: "SR" }], OM);
    expect(t).toMatchObject({ subtotal: 150, vat: 2.5, selfAssessed: 5, total: 152.5 });
  });

  it("puts each code in its box of the return, and nets VAT due against input VAT", () => {
    const rows = [
      { code: "SR", accountType: "income", systemKey: null, base: 1000, credit: 1000 },
      { code: "SR", accountType: "liability", systemKey: "vat_output", base: 0, credit: 50 },
      { code: "ZR", accountType: "income", systemKey: null, base: 200, credit: 200 },
      { code: "XP", accountType: "income", systemKey: null, base: 300, credit: 300 },
      { code: "SR", accountType: "expense", systemKey: null, base: 400, credit: -400 },
      { code: "SR", accountType: "asset", systemKey: "vat_input", base: 0, credit: -20 },
      { code: "FA", accountType: "asset", systemKey: null, base: 600, credit: -600 },
      { code: "FA", accountType: "asset", systemKey: "vat_input", base: 0, credit: -30 },
      { code: "RC", accountType: "expense", systemKey: null, base: 100, credit: -100 },
      { code: "RC", accountType: "liability", systemKey: "vat_output_rc", base: 0, credit: 5 },
      { code: "RC", accountType: "asset", systemKey: "vat_input_rc", base: 0, credit: -5 },
    ];
    const r = buildOmReturn(rows);
    const box = (b: string) => r.rows.find((x) => x.box === b)!;
    expect(box("1a")).toMatchObject({ amount: 1000, vat: 50 });
    expect(box("1b").amount).toBe(200);
    expect(box("3a").amount).toBe(300);
    expect(box("2b")).toMatchObject({ amount: 100, vat: 5 });
    expect(box("6a")).toMatchObject({ amount: 500, vat: 25 });
    expect(box("6c")).toMatchObject({ amount: 600, vat: 30 });
    expect(box("5a").vat).toBe(55);
    expect(box("6e").vat).toBe(55);
    expect(r).toMatchObject({ totalOutput: 55, totalInput: 55, payable: 0, outputStandard: 50, outputSelfAssessed: 5, inputStandard: 50, inputSelfAssessed: 5 });
    expect(buildReturn("OM_VAT", rows, "").payable).toBe(0);
    expect(r.boxes).toEqual({ output: "5a", input: "6e", net: "7" });
  });

  it("posts a bill's VAT under the codes that charged it, so fixed assets land in their own box", () => {
    const t = docTax([{ net: 1000, code: "SR" }, { net: 2000, code: "FA" }], OM);
    const lines = billLines({ number: "BL-1", supplierId: 1, category: "office", orderId: null, dealId: null, parts: t.parts, vatAmount: t.vat, total: t.total });
    expect(journalProblem(lines)).toBeNull();
    const vat = lines.filter((l) => l.account === "vat_input").map((l) => [l.taxCode, l.debit]);
    expect(vat).toEqual([["SR", 50], ["FA", 100]]);
  });
});
