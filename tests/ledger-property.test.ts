import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { journalProblem, journalTotals } from "@/lib/ledger/journal";
import { advanceAppliedLines, advanceReturnedLines, billLines, closingStockLines, creditNoteLines, debitNoteLines, expenseLines, groupSaleParts, invoiceLines, openingStockLines, receiptLines, supplierAdvanceAppliedLines, supplierAdvanceReturnedLines, supplierPaymentLines } from "@/lib/ledger/rules";
import { fromMinor } from "@/lib/money";

/** Whole fils, so nothing here depends on how decimals round. */
const fils = (max = 100_000_000) => fc.integer({ min: 1, max }).map((x) => fromMinor(x, 2));

const invoice = fc
  .record({ net: fc.integer({ min: 1, max: 100_000_000 }), servicePart: fc.double({ min: 0, max: 1, noNaN: true }), vat: fc.integer({ min: 0, max: 5_000_000 }) })
  .map(({ net, servicePart, vat }) => ({
    companyId: 7,
    orderId: null,
    dealId: null,
    number: "I",
    parts: groupSaleParts([
      { lineKind: "product" as const, code: vat > 0 ? "SR" : "ZR", net: fromMinor(net - Math.floor(net * servicePart), 2) },
      { lineKind: "service" as const, code: vat > 0 ? "SR" : "ZR", net: fromMinor(Math.floor(net * servicePart), 2) },
    ]),
    vatAmount: fromMinor(vat, 2),
    total: fromMinor(net + vat, 2),
  }));

const bill = fc.record({ net: fc.integer({ min: 1, max: 100_000_000 }), vat: fc.integer({ min: 0, max: 5_000_000 }), category: fc.constantFrom("cogs", "services", "rent", "transport") }).map(({ net, vat, category }) => ({
  number: "B",
  supplierId: 4,
  category,
  orderId: null,
  dealId: null,
  parts: [{ code: vat > 0 ? "SR" : "OS", net: fromMinor(net, 2), selfAssessed: 0 }],
  vatAmount: fromMinor(vat, 2),
  total: fromMinor(net + vat, 2),
}));

/** A payment split into parts, with whatever is left as an advance. */
const split = fc.array(fc.integer({ min: 1, max: 10_000_000 }), { maxLength: 8 }).chain((parts) => {
  const used = parts.reduce((s, p) => s + p, 0);
  return fc.integer({ min: 0, max: 10_000_000 }).filter((extra) => used + extra > 0).map((extra) => ({ amount: fromMinor(used + extra, 2), parts: parts.map((x) => fromMinor(x, 2)), extra: fromMinor(extra, 2) }));
});

describe("every posting balances, whatever the amounts", () => {
  it("invoices and credit notes, in any split of products and services", () => {
    fc.assert(
      fc.property(invoice, (i) => {
        const inv = invoiceLines(i);
        expect(journalProblem(inv)).toBeNull();
        expect(journalTotals(inv).debit).toBe(i.total);
        const cn = creditNoteLines({ ...i, creditNumber: "C" });
        expect(journalProblem(cn)).toBeNull();
        expect(journalTotals(cn).debit).toBe(i.total);
      }),
    );
  });

  it("bills and expenses", () => {
    fc.assert(
      fc.property(bill, (b) => {
        expect(journalProblem(billLines(b))).toBeNull();
        expect(journalProblem(expenseLines({ ...b, bankLedgerAccountId: 9 }))).toBeNull();
      }),
    );
  });

  it("bills with reverse charge, bills partly of stock items, and debit notes", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000_000 }), fc.integer({ min: 1, max: 100_000_000 }), fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom("cogs", "services", "rent"), (sr, rc, share, category) => {
        const vat = Math.round(sr * 0.05);
        const self = Math.round(rc * 0.05);
        const parts = [
          { code: "SR", net: fromMinor(sr, 2), selfAssessed: 0, stock: fromMinor(Math.floor(sr * share), 2) },
          { code: "RC", net: fromMinor(rc, 2), selfAssessed: fromMinor(self, 2) },
        ];
        const facts = { number: "B", supplierId: 4, category, orderId: null, dealId: null, parts, vatAmount: fromMinor(vat, 2), total: fromMinor(sr + rc + vat, 2) };
        expect(journalProblem(billLines(facts))).toBeNull();
        expect(journalProblem(expenseLines({ ...facts, bankLedgerAccountId: 9 }))).toBeNull();
        expect(journalProblem(debitNoteLines({ ...facts, billNumber: "B" }))).toBeNull();
        // the return reads the taxable amount from the lines: the whole net, however much of it is stock
        expect(Math.round(billLines(facts).reduce((s, l) => s + (l.taxCode === "SR" ? (l.taxBase ?? 0) : 0), 0) * 100)).toBe(sr);
      }),
    );
  });

  it("receipts and vouchers across any documents: the advance is exactly what is left", () => {
    fc.assert(
      fc.property(split, ({ amount, parts, extra }) => {
        const r = receiptLines({ bankLedgerAccountId: 9, amount, companyId: 7, number: "R", allocations: parts.map((p, i) => ({ amount: p, invoiceNumber: `I${i}` })) });
        expect(journalProblem(r)).toBeNull();
        expect(r.find((l) => l.account === "customer_advances")?.credit ?? 0).toBe(extra);
        const v = supplierPaymentLines({ bankLedgerAccountId: 9, amount, supplierId: 4, number: "V", allocations: parts.map((p, i) => ({ amount: p, billNumber: `B${i}` })) });
        expect(journalProblem(v)).toBeNull();
        expect(v.find((l) => l.account === "supplier_advances")?.debit ?? 0).toBe(extra);
      }),
    );
  });

  it("applying an advance and taking it back cancel out", () => {
    fc.assert(
      fc.property(fils(), (amount) => {
        const c = { amount, companyId: 7, paymentNumber: "R", invoiceNumber: "I" };
        const s = { amount, supplierId: 4, paymentNumber: "V", billNumber: "B" };
        for (const [on, off] of [[advanceAppliedLines(c), advanceReturnedLines(c)], [supplierAdvanceAppliedLines(s), supplierAdvanceReturnedLines(s)]]) {
          expect(journalProblem(on)).toBeNull();
          expect(journalProblem(off)).toBeNull();
          const net = new Map<string, number>();
          for (const l of [...on, ...off]) net.set(String(l.account), Math.round(((net.get(String(l.account)) ?? 0) + (l.debit ?? 0) - (l.credit ?? 0)) * 100) / 100);
          expect([...net.values()].every((v) => v === 0)).toBe(true);
        }
      }),
    );
  });

  it("the stock counts: at the end of a period, and when item stock starts", () => {
    fc.assert(
      fc.property(fils(), fils(), (a, b) => {
        for (const stock of [closingStockLines(a, b, "count"), openingStockLines({ counted: a, inBooks: b, offset: "cogs", description: "start" })]) {
          if (a === b) expect(stock).toBeNull();
          else expect(journalProblem(stock!)).toBeNull();
        }
      }),
    );
  });
});
