/**
 * The Oman VAT return, worked out from what the ledger holds per tax code. Pure, so every box is easy to test.
 *
 * Box numbers and wording as published guides show the Oman Tax Authority's form (1a to 7). They are not taken from the
 * authority's own text, so the page asks for an accountant's check before the first real filing (console › Countries).
 */
import { fromMilli, toMilli } from "@/lib/money";
import { omVat } from "./om-vat";
import type { VatBoxRow, VatLedgerRow, VatReturn } from "./return-types";

export function buildOmReturn(rows: readonly VatLedgerRow[]): VatReturn {
  const net = new Map<string, number>();
  const vat = new Map<string, number>();
  const add = (m: Map<string, number>, box: string, v: number) => m.set(box, (m.get(box) ?? 0) + toMilli(v));
  // what each VAT account holds, for the settlement that clears them
  const acc = { input: 0, inputRc: 0 };
  for (const r of rows) {
    const def = omVat.codes.find((c) => c.code === r.code);
    if (!def) continue;
    if (r.systemKey === "vat_output") add(vat, "1a", r.credit);
    else if (r.systemKey === "vat_output_rc") add(vat, r.code === "IP" ? "4a" : "2b", r.credit);
    else if (r.systemKey === "vat_input") {
      add(vat, r.code === "FA" ? "6c" : r.code === "IC" ? "6b" : "6a", -r.credit);
      acc.input += toMilli(-r.credit);
    } else if (r.systemKey === "vat_input_rc") {
      add(vat, r.code === "IP" ? "6b" : "6a", -r.credit);
      acc.inputRc += toMilli(-r.credit);
    }
    else {
      const boxes = r.accountType === "income" ? def.boxes.sale : def.boxes.purchase;
      for (const box of boxes) add(net, box, r.base);
      // reverse charge and imports are also the base of the input boxes their VAT is recovered in
      if (r.accountType !== "income") {
        if (r.code === "RC") add(net, "6a", r.base);
        if (r.code === "IP" || r.code === "IC") add(net, "6b", r.base);
      }
    }
  }
  const n = (box: string) => fromMilli(net.get(box) ?? 0);
  const v = (box: string) => fromMilli(vat.get(box) ?? 0);
  const due = ["1a", "2a", "2b", "4a"].reduce((s, b) => s + (vat.get(b) ?? 0), 0);
  const input = ["6a", "6b", "6c"].reduce((s, b) => s + (vat.get(b) ?? 0), 0);
  const out: VatBoxRow[] = [
    { box: "", label: "Supplies", amount: null, vat: null, heading: true },
    { box: "1a", label: "Supplies of goods and services taxed at 5%", amount: n("1a"), vat: v("1a") },
    { box: "1b", label: "Supplies of goods and services taxed at 0%", amount: n("1b"), vat: null },
    { box: "1c", label: "Supplies of goods and services exempt from tax", amount: n("1c"), vat: null },
    { box: "1d", label: "Supplies of goods, tax levy shifted to the recipient inside the GCC", amount: 0, vat: null },
    { box: "1e", label: "Supplies of services, tax levy shifted to the recipient inside the GCC", amount: 0, vat: null },
    { box: "", label: "Purchases subject to the reverse charge", amount: null, vat: null, heading: true },
    { box: "2a", label: "Purchases from the GCC subject to the reverse charge", amount: 0, vat: 0 },
    { box: "2b", label: "Purchases from outside the GCC subject to the reverse charge", amount: n("2b"), vat: v("2b") },
    { box: "", label: "Exports and imports", amount: null, vat: null, heading: true },
    { box: "3a", label: "Exports", amount: n("3a"), vat: null },
    { box: "4a", label: "Import of goods (postponed payment)", amount: n("4a"), vat: v("4a") },
    { box: "4b", label: "Total goods imported", amount: n("4b"), vat: null },
    { box: "", label: "VAT due", amount: null, vat: null, heading: true },
    { box: "5a", label: "Total VAT due", amount: null, vat: fromMilli(due), strong: true },
    { box: "5b", label: "Adjustment of VAT due", amount: null, vat: 0 },
    { box: "", label: "Input VAT", amount: null, vat: null, heading: true },
    { box: "6a", label: "Purchases (except import of goods)", amount: n("6a"), vat: v("6a") },
    { box: "6b", label: "Import of goods", amount: n("6b"), vat: v("6b") },
    { box: "6c", label: "VAT on the acquisition of fixed assets", amount: n("6c"), vat: v("6c") },
    { box: "6d", label: "Adjustment of input VAT credit", amount: null, vat: 0 },
    { box: "6e", label: "Total input VAT credit", amount: null, vat: fromMilli(input), strong: true },
    { box: "", label: "Net VAT", amount: null, vat: null, heading: true },
    { box: "7", label: due - input >= 0 ? "Net VAT payable" : "Net VAT refundable", amount: null, vat: fromMilli(Math.abs(due - input)), strong: true },
  ];
  return {
    emirate: "",
    rows: out,
    outputStandard: v("1a"),
    outputSelfAssessed: fromMilli((vat.get("2b") ?? 0) + (vat.get("4a") ?? 0)),
    inputStandard: fromMilli(acc.input),
    inputSelfAssessed: fromMilli(acc.inputRc),
    totalOutput: fromMilli(due),
    totalInput: fromMilli(input),
    payable: fromMilli(due - input),
    boxes: { output: "5a", input: "6e", net: "7" },
  };
}
