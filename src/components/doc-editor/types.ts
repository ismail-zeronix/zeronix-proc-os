import type { CustomerInfo } from "@/app/(app)/sales/editor-actions";
import type { ReactNode } from "react";
import type { PickedDeal } from "@/components/deal-picker";
import type { PickedItem } from "@/components/item-picker";
import type { QuoteBrand } from "@/components/doc-parts";
import type { PickedCustomer } from "@/components/party-pickers";
import type { OrderOption, SupplierOption } from "@/components/purchases-ui";
import type { DocEditorSettings } from "@/lib/doc-editor-settings";
import type { PrintFacts } from "@/lib/draft-doc";
import type { SalesBase } from "@/lib/sales-base";
import type { WaitingLine } from "@/lib/waiting-lines";
import type { Billing, checks, DocLine, DocState, DocSums, DocType, LineKind, Stage } from "./state";

/** What each document type shows. Everything else of the editor is the same code. */
export const TYPES: Record<DocType, { tab: string; save: string; list: string; add: string; cols: { disc?: boolean; cost?: boolean; margin?: boolean; vat?: boolean; sections?: boolean } }> = {
  quote: { tab: "Quote", save: "Make quote", list: "quotes", add: "Custom item", cols: { disc: true, cost: true, margin: true, sections: true } },
  order: { tab: "Sales order", save: "Confirm order", list: "orders", add: "Custom item", cols: { disc: true, cost: true, margin: true, sections: true } },
  invoice: { tab: "Invoice", save: "Issue invoice", list: "invoices", add: "Custom item", cols: { disc: true, cost: true, vat: true, sections: true } },
  bill: { tab: "Bill", save: "Save bill", list: "bills", add: "Typed line", cols: { vat: true } },
  po: { tab: "Purchase order", save: "Save purchase order", list: "purchase-orders", add: "Typed line", cols: { vat: true } },
};

export interface EditorProps {
  /** Where the form starts: the defaults or the saved document, with the person's own draft over it. */
  initial: DocState;
  /** Links stay in the app the person came from. */
  base: SalesBase;
  can: { finance: boolean; findPrice: boolean };
  /** A saved document opens to look at; `edit`: its address asked to change it straight away. */
  mode: "new" | "view" | "edit";
  settings: DocEditorSettings;
  rules: { itemsOnly: boolean; allowNew: boolean; ourTrn: string; stockStart: string | null; /** What a typed line starts as: a product for a trader, a service for a service company. */ newKind: LineKind };
  info: CustomerInfo | null;
  /** A new project invoice: what was agreed and invoiced, and its quote. */
  billing: Billing | null;
  people: { id: number; name: string }[];
  defaults: { marginPct: number; quoteTerms: string; invoiceNote: string; invoiceTerms: string };
  nextNumber: string;
  /**
   * The draft the address asked for (0 = none), and the one found. A new document starts from it. A saved one keeps the
   * person's unsaved changes in `mine` until they press Edit; `late`: it was saved since, so they are only offered.
   */
  askedDraft: number;
  draft: { id: number; savedAt: string; late: boolean; /** A bill Claude entered. */ shared: boolean; mine: DocState | null } | null;
  /** A saved document being changed. */
  edit: { id: number; number: string; version: number; customerLocked: boolean; /** The deal and the salesperson stay too (answered quote, order). */ dealLocked?: boolean; note: string | null; /** Invoice and bill: a reason is needed. */ request: { id: number; note: string; byName: string | null } | null } | null;
  view: DocView | null;
  /** Our details and template, for the Preview. A bill is the supplier's own paper: none. */
  print: { brand: QuoteBrand; facts: PrintFacts } | null;
  /** A new bill opened from a draft: its scans, under the checks. */
  scans?: ReactNode;
  /** Only for a bill. */
  purchase: { suppliers: SupplierOption[]; orders: OrderOption[]; invoices: OrderOption[]; projects: OrderOption[]; waiting: WaitingLine[] } | null;
}

/** What the page of a saved document shows while it is only looked at, around the same form. */
export interface DocView {
  /** Beside the number: its status, customer and deal. */
  badge: ReactNode;
  about: ReactNode;
  /** The buttons of the page: payment, delivery, email... */
  actions: ReactNode;
  /** Lines above the form: change requests, cancelled. */
  notices?: ReactNode;
  /** In the Summary card under the total: paid, still owed, due. */
  money: readonly (readonly [label: string, value: string])[];
  /** Cards under the Summary: payments, costs, files. They hold the real profit when `realProfit`. */
  more?: ReactNode;
  realProfit?: boolean;
  /** The totals as saved. */
  totals: { subtotal: number; vat: number; total: number };
  /** The paper as the customer gets it; none for an opening balance and a supplier bill. */
  paper: ReactNode;
  /** A proposal is printed from its own page. */
  printHref?: string;
  canEdit: boolean;
  /** Why this person cannot change it. */
  locked?: string;
  /** Just saved: the Preview opens first. */
  preview: boolean;
}

export interface Columns {
  disc: boolean;
  cost: boolean;
}

/** What the parts of the screen share. */
export interface Ed {
  p: EditorProps;
  /** A saved document that is only looked at: nothing can be typed. */
  viewing: boolean;
  s: DocState;
  t: DocSums;
  check: ReturnType<typeof checks>;
  info: CustomerInfo | null;
  billing: Billing | null;
  /** Project invoice: bill the whole quote, a part of the agreed amount, or lines typed here. */
  bill: (what: "whole" | "part" | "own") => void;
  setStage: (stage: Stage) => void;
  pickDeal: (deal: PickedDeal | null) => void;
  cols: Columns;
  setCols: (c: Columns) => void;
  /** Item lines move stock on this document's date. */
  moves: boolean;
  /** A saved document, or one made from a quote: its kind, customer and deal stay. */
  fixed: boolean;
  /** Invoice: a product sale or a project. */
  pickKind: (kind: "product" | "project") => void;
  current: number | null;
  setCurrent: (key: number) => void;
  set: (patch: Partial<DocState>) => void;
  line: (key: number, next: Partial<DocLine> | ((l: DocLine) => DocLine)) => void;
  add: (over?: Partial<DocLine>, focus?: "Description" | "Quantity" | null) => number;
  addMany: (lines: Partial<DocLine>[]) => void;
  addSection: () => void;
  copy: (key: number) => void;
  remove: (key: number) => void;
  pickFor: (key: number | null) => void;
  /** An item as a line; `scan`: scanned, so the same item again only counts one up. */
  addItem: (it: PickedItem, scan: boolean) => void;
  pickCompany: (c: PickedCustomer | null) => void;
  /** The customer's own record was corrected: the document shows it at once. */
  customerEdited: (c: PickedCustomer) => void;
  open: (w: "paste" | "deal" | "waiting") => void;
  /** Bill: sold goods no bill covers yet, and those of the linked sale a typed line must match. */
  waiting: WaitingLine[];
  saleWaits: WaitingLine[];
  pickSale: (v: string) => void;
}

export const focusField = (key: number, label: string) => setTimeout(() => document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-line="${key}"] [aria-label="${label}"]`)?.select(), 60);
