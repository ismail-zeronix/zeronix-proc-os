import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { customerInfo } from "@/app/(app)/sales/editor-actions";
import { restore, startBilling, type DocState, type DocType } from "@/components/doc-editor/state";
import type { DocView, EditorProps } from "@/components/doc-editor/types";
import type { OrderOption, SupplierOption } from "@/components/purchases-ui";
import { db, schema } from "@/db";
import { documentDetails, nextInvoiceNumber } from "@/lib/accounts-data";
import type { Access } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";
import { docVersion, editDraft, newDocDraft } from "@/lib/doc-drafts";
import { parseDocEditor } from "@/lib/doc-editor-settings";
import type { PrintFacts } from "@/lib/draft-doc";
import { lineStockOf, stockStartOf } from "@/lib/inventory/data";
import { invoiceLineRules } from "@/lib/invoice-deal";
import { currentOrgId } from "@/lib/org";
import { directInvoiceOptions, orderOptions, projectOptions, supplierOptions } from "@/lib/purchases-data";
import { projectBilling } from "@/lib/project-money";
import { orderedLineIds, poSaleOptions } from "@/lib/purchase-orders";
import { addDays } from "@/lib/quotation";
import { quoteBrand } from "@/lib/quote-view";
import { quoteDefaults } from "@/lib/quotes-data";
import { param, type SalesBase } from "@/lib/sales-base";
import { salesPeople } from "@/lib/sales-data";
import { bankFor, brandFor, type SellerSnapshot } from "@/lib/seller";
import { getSettings } from "@/lib/settings";
import { waitingLines } from "@/lib/waiting-lines";

export type SearchParams = Record<string, string | string[] | undefined>;
export const idParam = (v: string | string[] | undefined) => {
  const n = Number(param(v));
  return Number.isInteger(n) && n > 0 ? n : 0;
};

/** What a new document starts with, from the settings. */
export async function docDefaults(access: Access): Promise<Partial<DocState>> {
  const [s, q, people] = await Promise.all([getSettings(), quoteDefaults(), salesPeople()]);
  return {
    date: dubaiToday(),
    validUntil: addDays(dubaiToday(), q.validDays),
    termsDays: Math.max(0, Math.floor(Number(s.default_terms_days)) || 0),
    vatPct: q.vatPct,
    ownerId: people.some((p) => p.id === access.user.id) ? access.user.id : (people[0]?.id ?? access.user.id),
    quoteTerms: q.terms,
    invoiceNote: s.invoice_notes,
    invoiceTerms: s.invoice_terms,
    kind: parseDocEditor(s.doc_editor).invoiceKind,
  };
}

const withOwn = <T extends { id: number }>(list: T[], own?: T) => (own && !list.some((x) => x.id === own.id) ? [own, ...list] : list);

/** The change request an admin's edit carries out (`?request=`). */
export async function requestOf(id: number, docType: "invoice" | "bill", docId: number) {
  if (!id) return null;
  const c = schema.changeRequests;
  const [r] = await db
    .select({ id: c.id, note: c.note, byName: schema.users.name })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.requestedBy))
    .where(and(eq(c.id, id), eq(c.docType, docType), eq(c.docId, docId), eq(c.status, "pending")));
  return r ?? null;
}

/** A saved document's own facts, which its paper keeps showing. */
export interface Printed {
  number: string;
  createdAt: Date;
  preparedBy: string;
  /** An invoice: our details as they were when it was issued. */
  seller?: SellerSnapshot | null;
}

/** What the paper shows besides what is typed: our details, template and bank, and the people who can sign a quote. */
async function printProps(type: DocType, authorIds: number[], me: string, saved?: Printed): Promise<{ brand: Awaited<ReturnType<typeof quoteBrand>>; facts: PrintFacts }> {
  const U = schema.users;
  const quote = type === "quote";
  const [brand, det, authors] = await Promise.all([
    quoteBrand(quote ? "quote" : "invoice"),
    documentDetails(),
    quote && authorIds.length ? db.select({ id: U.id, name: U.name, email: U.email, jobTitle: U.jobTitle, phone: U.phone, mobile: U.mobile }).from(U).where(inArray(U.id, authorIds)) : [],
  ]);
  return { brand: brandFor(brand, saved?.seller), facts: { bank: bankFor(det.bank, saved?.seller), number: saved?.number ?? null, createdAt: saved?.createdAt.toISOString() ?? null, preparedBy: saved ? saved.preparedBy : me, authors } };
}

/**
 * Everything the document editor needs, for any type: the person's draft over the document, what is in stock now, the
 * customer's balance, the settings and the lists. `edit` and `view`: a saved document, which opens to look at, or for
 * changes when its address says `?edit=1`. Costs go only to the accounts team.
 */
export async function editorProps(access: Access, o: { base: SalesBase; initial: DocState; searchParams?: SearchParams; edit?: Omit<NonNullable<EditorProps["edit"]>, "version">; /** A saved document: what its page shows around the form. */ view?: DocView; /** A bill: its own supplier and sale, also when the lists no longer offer them. */ own?: { supplier?: SupplierOption; order?: OrderOption; invoice?: OrderOption; project?: OrderOption }; people?: { id: number; name: string }[]; printed?: Printed }): Promise<EditorProps> {
  const { initial, edit } = o;
  const type: DocType = initial.type;
  const orgId = await currentOrgId();
  const askedDraft = edit ? 0 : idParam(o.searchParams?.draft);
  const version = edit ? await docVersion(db, type, edit.id) : 0;
  const draft = edit ? (!o.view?.canEdit ? null : await editDraft(orgId, access.user.id, type, edit.id, version)) : await newDocDraft(orgId, access.user.id, type, askedDraft, access.finance);

  // stock and costs as they are now, not as they were when the line was picked or the draft was saved
  const withStock = async (s: DocState): Promise<DocState> => {
    const stock = access.trader ? await lineStockOf(orgId, s.lines.map((l) => l.itemId)) : new Map<number, never>();
    return {
      ...s,
      lines: s.lines.map((l) => {
        const now = l.itemId && !l.waits ? stock.get(l.itemId) : null;
        return now ? { ...l, stock: access.finance ? now : { ...now, avgCost: null, purchasePrice: null } } : l;
      }),
    };
  };
  const clean = await withStock(initial);
  const mine = draft ? await withStock(restore(clean, draft.data)) : null;
  const drafted = !!mine && !edit;
  const kept = drafted ? mine! : clean;
  const billing = !edit && type === "invoice" && kept.kind === "project" && kept.deal ? await projectBilling(kept.deal.id, kept.quote?.id) : null;
  const shown = drafted ? kept : startBilling(kept, billing);

  const bill = type === "bill";
  const po = type === "po";
  const [settings, defaults, people, rules, stockStart, nextNumber, info, purchase, poLists] = await Promise.all([
    getSettings(),
    quoteDefaults(),
    o.people ?? salesPeople(),
    invoiceLineRules(orgId),
    access.trader ? stockStartOf(orgId) : null,
    type === "invoice" && !edit ? nextInvoiceNumber() : "",
    // a customer the person can no longer open: the form says so when it is saved
    shown.company ? customerInfo(shown.company.id, type === "quote" ? edit?.id : undefined).catch(() => null) : null,
    bill ? Promise.all([supplierOptions(), orderOptions(), directInvoiceOptions(), projectOptions(), waitingLines(orgId)]).then(([suppliers, orders, invoices, projects, waiting]) => ({ suppliers: withOwn(suppliers, o.own?.supplier), orders: withOwn(orders, o.own?.order), invoices: withOwn(invoices, o.own?.invoice), projects: withOwn(projects, o.own?.project), waiting })) : null,
    po ? Promise.all([supplierOptions(), poSaleOptions(access), waitingLines(orgId), orderedLineIds(edit?.id)]) : null,
  ]);
  // a purchase order: the sales the person sees, and their goods not ordered yet on another open purchase order
  const poPurchase = poLists && {
    suppliers: withOwn(poLists[0], o.own?.supplier),
    orders: withOwn(poLists[1].orders, o.own?.order),
    invoices: withOwn(poLists[1].invoices, o.own?.invoice),
    projects: withOwn(poLists[1].projects, o.own?.project),
    waiting: poLists[2].filter((w) => !(w.orderLineId && poLists[3].has(w.orderLineId)) && [...poLists[1].orders.map((x) => `o${x.id}`), ...poLists[1].invoices.map((x) => `i${x.id}`), ...poLists[1].projects.map((x) => `p${x.id}`)].includes(w.sale)),
  };
  return {
    initial: shown,
    base: o.base,
    can: { finance: access.finance, findPrice: access.apps.includes("procurement") },
    mode: !edit ? "new" : o.view?.canEdit && param(o.searchParams?.edit) === "1" ? "edit" : "view",
    view: o.view ?? null,
    settings: parseDocEditor(settings.doc_editor),
    rules: { ...rules, ourTrn: settings.quote_trn.trim(), stockStart, newKind: access.trader ? "product" : "service" },
    info,
    billing,
    people: people.map((p) => ({ id: p.id, name: p.name })),
    defaults: { marginPct: defaults.marginPct, quoteTerms: defaults.terms, invoiceNote: settings.invoice_notes, invoiceTerms: settings.invoice_terms },
    nextNumber,
    print: bill ? null : await printProps(type, people.map((x) => x.id), access.user.name, o.printed),
    askedDraft,
    draft: draft ? { id: draft.id, savedAt: draft.savedAt, late: draft.stale, shared: draft.shared, mine: edit ? mine : null } : null,
    edit: edit ? { ...edit, version } : null,
    purchase: purchase ?? poPurchase,
  };
}
