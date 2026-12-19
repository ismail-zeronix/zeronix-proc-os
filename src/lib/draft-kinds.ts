import type { Right } from "@/modules";

/** The documents whose form saves itself as a draft, and what a person needs to make one. */
export const DRAFT_KINDS = {
  quote: { right: "quotes.make", path: "/quotes/new", noun: "quote" },
  invoice: { right: "invoices.make", path: "/invoices/new", noun: "invoice" },
  bill: { right: "bills.make", path: "/bills/new", noun: "bill" },
  po: { right: "purchaseOrders.make", path: "/purchase-orders/new", noun: "purchase order" },
} as const satisfies Record<string, { right: Right; path: string; noun: string }>;
export type DraftKind = keyof typeof DRAFT_KINDS;

/** Raised when a form keeps its values in another shape: older drafts of that kind are then left out. */
export const DRAFT_SHAPE: Record<DraftKind, number> = { quote: 1, invoice: 1, bill: 1, po: 1 };
