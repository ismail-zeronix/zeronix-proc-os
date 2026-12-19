import { describe, expect, it } from "vitest";
import { currencyFormat } from "@/lib/currency";
import { fitsCurrency, formatAmount, fromMinor, money, roundMoney, toMinor } from "@/lib/money";
import { lineTotal, sellPrice, totals } from "@/lib/quotation";
import { docTax, lineVats } from "@/lib/tax/doc-tax";
import { checkPaymentAmount } from "@/lib/invoicing";
import { amountInWords } from "@/lib/words";
import { shareOf, takeOut } from "@/lib/inventory/costing";

/** An Omani company: rials of 1000 baisa, Oman VAT. */
const OMR = { ...currencyFormat("OMR"), vatFrom: "2018-01-01", tax: "OM_VAT", country: "OM" } as const;
const AED = { ...currencyFormat("AED"), vatFrom: "2018-01-01", tax: "AE_VAT", country: "AE" } as const;

describe("money in a three-decimal currency", () => {
  it("knows which currencies have three decimals", () => {
    expect(OMR.decimals).toBe(3);
    expect(AED.decimals).toBe(2);
  });

  it("rounds and counts in baisa, not fils", () => {
    expect(roundMoney(1.2345, 3)).toBe(1.235);
    expect(roundMoney(1.2345, 2)).toBe(1.23);
    expect(toMinor(1.25, 3)).toBe(1250);
    expect(fromMinor(1250, 3)).toBe(1.25);
    expect(fitsCurrency(1.255, 3)).toBe(true);
    expect(fitsCurrency(1.255, 2)).toBe(false);
  });

  it("keeps the baisa on lines, VAT and totals", () => {
    expect(lineTotal({ qty: 3, unitPrice: 1.755 }, 3)).toBe(5.265);
    const t = totals([{ qty: 3, unitPrice: 1.755 }], 5, 3);
    expect(t).toMatchObject({ subtotal: 5.265, vat: 0.263, total: 5.528 });
    const d = docTax([{ net: 5.265, code: "SR" }], OMR);
    expect(d).toMatchObject({ subtotal: 5.265, vat: 0.263, total: 5.528 });
    // the same goods in dirhams round to the fil
    expect(totals([{ qty: 3, unitPrice: 1.755 }], 5, 2)).toMatchObject({ subtotal: 5.27, vat: 0.26, total: 5.53 });
  });

  it("shares VAT over lines in baisa, adding up exactly", () => {
    const parts = lineVats([{ net: 0.3, ratePct: 5 }, { net: 0.3, ratePct: 5 }, { net: 0.3, ratePct: 5 }], 0.045, 3);
    expect(parts.reduce((s, x) => s + x, 0)).toBeCloseTo(0.045, 10);
    expect(parts).toEqual([0.015, 0.015, 0.015]);
  });

  it("suggests cheap prices to the baisa and dear ones to the whole rial", () => {
    expect(sellPrice(1.75, 10, 3)).toBe(1.925);
    expect(sellPrice(1000, 8, 3)).toBe(1080);
  });

  it("writes amounts with every decimal, in words with baisa", () => {
    expect(money(1250.5, OMR)).toBe("OMR 1,250.500");
    expect(formatAmount(0.25, OMR)).toBe("0.250");
    expect(money(1250.5, AED)).toBe("AED 1,250.50");
    expect(amountInWords(12.5, OMR)).toBe("Omani Rials Twelve and Five Hundred Baisa Only");
    expect(amountInWords(2625.5, AED)).toBe("UAE Dirhams Two Thousand Six Hundred Twenty-Five and Fifty Fils Only");
  });

  it("refuses a payment with more decimals than the currency", () => {
    expect(checkPaymentAmount(1.255, 10, OMR)).toBeNull();
    expect(checkPaymentAmount(1.255, 10, AED)).toMatch(/AED amounts have 2 decimals/);
    expect(checkPaymentAmount(11, 10, OMR)).toMatch(/more than the OMR 10.000/);
  });

  it("values stock to the baisa", () => {
    const out = takeOut({ qty: 3, value: 10 }, 1, 3);
    expect(out.value).toBe(3.333);
    expect(out.next.value).toBe(6.667);
    expect(shareOf(10, 1, 3, 3)).toBe(3.333);
    expect(shareOf(10, 1, 3, 2)).toBe(3.33);
  });
});
