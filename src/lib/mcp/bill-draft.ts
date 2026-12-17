import { z } from "zod";
import { blankDoc, linesFrom, sums, type DocState } from "@/components/doc-editor/state";
import { daysBetween } from "@/lib/invoicing";
import { CATEGORIES, categoryLabel, MAX_ROUND_OFF, typedVatProblem, type CategoryKey } from "@/lib/purchases";
import { money, round2 } from "@/lib/quotation";
import { CodedError } from "@/lib/user-error";
import { dayString } from "@/lib/validation";

/**
 * A supplier's bill as Claude read it, turned into a draft of the bill form (pure, no database). The form shows, checks and
 * saves it like one typed by hand, so the figures here come from the form's own sums.
 */

/** How the bill is taxed, in the words of the tools, and the VAT code its lines get. */
export const VAT_TYPES = { vat: "SR", rcm: "RC", zero: "OS" } as const;
export const VAT_TYPE_KEYS = ["vat", "zero", "rcm"] as const;
export type VatType = (typeof VAT_TYPE_KEYS)[number];
/** The VAT types on a saved bill, from its lines' codes. Goods cleared through customs are "import". */
export const vatTypesOf = (codes: readonly string[]): (VatType | "import")[] => [...new Set(codes.map((c) => (c === "SR" ? "vat" : c === "RC" ? "rcm" : c === "IM" ? "import" : "zero")))];

const day = dayString("Dates are YYYY-MM-DD");
const fils = (what: string) => z.number().max(1e10).refine((n) => Math.abs(round2(n) - n) < 1e-9, `${what} has more than 2 decimals. Enter that line as qty 1 with the line's amount, and put the quantity in the description`);
const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];

export const draftBillInput = z.object({
  supplier_id: z.number().int().positive().describe("From find_supplier or create_supplier"),
  bill_number: z.string().trim().min(1, "Give the bill number printed on the document").max(60).describe("The supplier's own invoice number, as printed"),
  bill_date: day.describe("YYYY-MM-DD, as printed"),
  due_date: day.optional().describe("YYYY-MM-DD; left out, the supplier's payment terms apply"),
  vat_type: z.enum(VAT_TYPE_KEYS).describe("vat: 5% VAT is charged. rcm: reverse charge, no VAT is charged and we account for it (a local reverse-charge invoice, services from abroad). zero: no VAT at all"),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1, "Describe each line").max(500),
        qty: fils("A quantity").refine((n) => n > 0, "Quantity must be above zero").refine((n) => n <= 1e7, "Check the quantity"),
        unit_price_aed: fils("A unit price").refine((n) => n >= 0, "A unit price cannot be below zero").describe("AED before VAT"),
        vat_aed: fils("A VAT amount").refine((n) => n >= 0, "VAT cannot be below zero").optional().describe("The line's VAT as printed, only when it differs from 5%"),
      }),
    )
    .min(1, "Add at least one line")
    .max(50, "A bill takes at most 50 lines here"),
  total_aed: fils("The total").refine((n) => n > 0, "The bill total must be above zero").describe("The total printed on the bill, with VAT when it is charged. Up to AED 1 off the lines is kept as round-off"),
  category: z.enum(CATEGORY_KEYS).default("cogs").describe(`What it was bought for. cogs = goods for resale (default); ${CATEGORIES.filter((c) => c.key !== "cogs").map((c) => `${c.key} = ${categoryLabel(c.key).toLowerCase()}`).join(", ")}`),
  is_proforma: z.boolean().default(false).describe("True for a proforma or quotation: it is kept, but cannot be posted until the tax invoice arrives"),
  buyer_name_on_bill: z.string().trim().max(120).optional().describe("The customer name printed on the bill"),
  notes: z.string().trim().max(700).default("").describe("Inside the company only"),
});
export type DraftBillInput = z.output<typeof draftBillInput>;

export interface BillSupplier {
  id: number;
  name: string;
  trn: string;
  termsDays: number;
  isActive: boolean;
}

export interface DraftBill {
  state: DocState;
  title: string;
  totals: { beforeVatAed: number; vatAed: number; rcmVatAed: number; roundOffAed: number; totalAed: number };
  warnings: string[];
}

/** The same bill number typed another way: "INV 001" is "inv001". */
export const sameRef = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** `closed`: why a bill of that day cannot be posted now (a locked period), if so. */
export function draftBill(a: DraftBillInput, supplier: BillSupplier, o: { today: string; closed?: string | null }): DraftBill {
  if (a.bill_date > o.today) throw new CodedError("INVALID_DATE", `The bill date ${a.bill_date} is in the future. Read it again: UAE bills are dated day/month/year.`);
  if (!supplier.isActive) throw new CodedError("SUPPLIER_INACTIVE", `${supplier.name} is switched off in Suppliers. Someone must switch it on before a bill can be entered.`, { supplierId: supplier.id });
  let termsDays = supplier.termsDays;
  if (a.due_date) {
    termsDays = daysBetween(a.bill_date, a.due_date);
    if (termsDays < 0 || termsDays > 365) throw new CodedError("INVALID_DATE", `The due date ${a.due_date} must be from the bill date (${a.bill_date}) to a year after it.`);
  }

  const taxCode = VAT_TYPES[a.vat_type];
  const typedVat = a.lines.some((l) => l.vat_aed !== undefined);
  if (a.vat_type !== "vat" && a.lines.some((l) => l.vat_aed)) throw new CodedError("INVALID_VAT", `vat_aed is only for vat_type "vat". On a "${a.vat_type}" bill the supplier charges no VAT.`);
  let vatOverride = "";
  if (a.vat_type === "vat" && typedVat) {
    const vat = round2(a.lines.reduce((n, l) => n + (l.vat_aed ?? round2(round2(l.qty * l.unit_price_aed) * 0.05)), 0));
    const bad = typedVatProblem(a.lines.map((l) => ({ qty: l.qty, unitCost: l.unit_price_aed, taxCode })), vat);
    if (bad) throw new CodedError("INVALID_VAT", bad);
    vatOverride = String(vat);
  }

  const buyer = a.buyer_name_on_bill?.replace(/\s+/g, " ").trim();
  const wrongBuyer = buyer && !/zeronix/i.test(buyer) ? `The bill is made out to "${buyer}", not Zeronix: its VAT may not be claimable.` : "";
  const base = blankDoc("bill", {
    date: a.bill_date,
    termsDays,
    supplierId: String(supplier.id),
    supplierRef: a.bill_number,
    category: a.category,
    notes: [a.notes, wrongBuyer].filter(Boolean).join("\n"),
    vatOverride,
    proforma: a.is_proforma,
    lines: linesFrom(a.lines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unit_price_aed, taxCode }))),
  });
  const worked = sums(base).tax;
  const roundOff = round2(a.total_aed - worked.total);
  if (Math.abs(roundOff) > MAX_ROUND_OFF) {
    throw new CodedError("TOTAL_MISMATCH", `The lines come to ${money(worked.total)} (${money(worked.subtotal)} before VAT + ${money(worked.vat)} VAT), but the bill says ${money(a.total_aed)}. Check the quantities, the prices (before VAT), the VAT type, and for a discount or delivery line that was missed.`, {
      beforeVatAed: worked.subtotal,
      vatAed: worked.vat,
      computedTotalAed: worked.total,
      billTotalAed: a.total_aed,
    });
  }
  const state: DocState = { ...base, roundOff: roundOff ? String(roundOff) : "" };
  const tax = sums(state).tax;

  const warnings = [
    a.is_proforma && "This is a proforma: it cannot be posted. When the tax invoice arrives, untick Proforma on the draft and type its number and date.",
    wrongBuyer,
    a.vat_type !== "zero" && !supplier.trn.trim() && `${supplier.name} has no TRN in the portal. Add the TRN printed on the bill to the supplier.`,
    o.closed && `It cannot be posted with this date: ${o.closed}`,
    a.category === "cogs" && a.lines.some((l) => !l.unit_price_aed) && 'A goods line has no price. Type its cost on the draft, or tick "Free of charge" there.',
  ].filter((x): x is string => !!x);

  return {
    state,
    title: `${supplier.name} · ${a.bill_number}`.slice(0, 200),
    totals: { beforeVatAed: tax.subtotal, vatAed: tax.vat, rcmVatAed: tax.selfAssessed, roundOffAed: roundOff, totalAed: tax.total },
    warnings,
  };
}
