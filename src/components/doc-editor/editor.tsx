"use client";

import { ChevronDown, ClipboardList, CopyPlus, FileCheck2, Files, FileText, Lock, Pencil, ReceiptText, Save, StickyNote, Truck, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { applyAdvance, createInvoice, updateInvoice } from "@/app/(app)/accounts/actions";
import { createPurchaseOrder, updatePurchaseOrder } from "@/app/(app)/accounts/po-actions";
import { createBill, updateBill } from "@/app/(app)/accounts/purchase-actions";
import { billingOf, customerInfo, deleteDraft, saveDraft, type CustomerInfo } from "@/app/(app)/sales/editor-actions";
import { createOrder, saveOrder } from "@/app/(app)/sales/order-actions";
import { offerLine, saveQuote } from "@/app/(app)/sales/quote-actions";
import { FindPrice } from "@/app/(app)/sales/quotes/new/find-price";
import { BackButton } from "@/components/back-button";
import { dialogOpen, ShortcutsButton } from "@/components/doc-shortcuts";
import { ItemPickerDialog, type PickedItem } from "@/components/item-picker";
import { ENTRY_SCROLL } from "@/components/line-table";
import type { PickedCustomer } from "@/components/party-pickers";
import { saleOf, warn } from "@/components/purchases-ui";
import { Button } from "@/components/ui/button";
import { WaitingLinesDialog } from "@/components/waiting-lines-ui";
import { WhyDialog } from "@/components/why-dialog";
import { dubaiToday } from "@/lib/dates";
import { termLines } from "@/lib/invoicing";
import { longDay, money, round2 } from "@/lib/quotation";
import { SALES_TAX_CODES, type PURCHASE_TAX_CODES } from "@/lib/tax/doc-tax";
import { errorText } from "@/lib/user-error";
import type { WaitingLine } from "@/lib/waiting-lines";
import { ImportDialog, PasteDialog } from "./dialogs";
import { ProjectBilling } from "./billing";
import { Choice, DocDetails } from "./header";
import { useTwinCheck } from "@/components/twin-check";
import { putDraft, useLeaveGuard, YesNo } from "./leave-guard";
import { DocLines } from "./lines";
import { Dock, Notice, TextBox, useColumns, type DockPart } from "./parts";
import { DocRight } from "./preview";
import { billLines, billStage, billWhole, blankLine, checks, convert, DOC_NAME, duplicate, isEmpty, lineOfWaiting, marginOfPrice, net, num, restStage, roundOffOf, saleLines, startBilling, sums, withCost, type DocLine, type DocState, type DocType } from "./state";
import { focusField, TYPES, type Ed, type EditorProps } from "./types";
import { useAutosave } from "./use-autosave";

const SHORTCUTS: [string[], string][] = [
  [["Ctrl", "Enter"], "Save the document"],
  [["Alt", "N"], "Pick an item for a new line"],
  [["F2"], "Pick an item for the line you are on"],
  [["Alt", "L"], "Add a typed line"],
  [["Alt", "P"], "Find a supplier price (quotes and orders)"],
  [["Alt", "Delete"], "Remove the line you are on"],
  [["Alt", "C"], "Pick the customer"],
  [["Enter"], "Name: go to the quantity. Number: go to the next line"],
  [["Shift", "Enter"], "In a name: add custom text under it"],
  [["?"], "Show these shortcuts"],
];

const TAB_ICONS = { quote: FileText, order: ClipboardList, invoice: ReceiptText };

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
const lastKey = (ls: readonly DocLine[]) => Math.max(0, ...ls.map((l) => l.key));
const withKeys = (lines: readonly Partial<DocLine>[], after: number) => lines.map((l, i) => blankLine(0, { ...l, key: after + i + 1 }));
const asData = (s: DocState) => s as unknown as Record<string, unknown>;

/** A saved document being looked at: the same boxes, filled and without borders, with text that can be selected and copied. */
const VIEW = "[&_:disabled]:opacity-100! [&_[data-slot=native-select-wrapper]]:opacity-100! [&_[data-slot=native-select-icon]]:hidden [&_:is(input,textarea,select):disabled]:cursor-text! [&_:is(input,textarea,select):disabled]:border-transparent! [&_:is(input,textarea):disabled]:bg-muted/50! [&_select:disabled]:bg-muted/50! [&_select:disabled]:pr-1! [&_input[type=date][value='']]:text-transparent! [&_#doc-co-addr:disabled]:bg-transparent! [&_input:disabled]:pointer-events-auto! [&_::placeholder]:text-transparent! [&_[aria-label='Add_a_supplier']]:hidden";

/**
 * A saved document opens to look at; Edit makes the same form typeable. While it is being changed it keeps what is typed,
 * also when a colleague's save reaches this page (saving then says so). Once saved, or only looked at, it starts again
 * from what the server has.
 */
export function DocEditor(p: EditorProps) {
  const [editing, setEditing] = useState(p.mode !== "view");
  const now = p.edit?.version ?? 0;
  const [version, setVersion] = useState(now);
  const [round, setRound] = useState(0);
  if (!editing && now !== version) setVersion(now);
  return (
    <Editor
      key={`${version}:${round}`}
      {...p}
      editing={editing}
      onEdit={() => setEditing(true)}
      onView={() => {
        setEditing(false);
        setRound((n) => n + 1);
      }}
    />
  );
}

/**
 * The one screen for a quote, sales order, invoice and supplier bill: new, saved, or being changed. `initial.type` decides what
 * shows; the model and its rules are in state.ts. Each type is saved by its own action, which checks everything again.
 */
function Editor({ editing, onEdit, onView, ...p }: EditorProps & { editing: boolean; onEdit: () => void; onView: () => void }) {
  const router = useRouter();
  const viewing = !editing;
  const [pending, start] = useTransition();
  // unsaved changes of their own come back with Edit, not while the document is looked at
  const mine = p.draft && !p.draft.late ? p.draft.mine : null;
  const [s, setS] = useState<DocState>(editing && mine ? mine : p.initial);
  const [restored, setRestored] = useState(editing && !!mine);
  // the version this form was opened on: a later save by someone else must not slip under it
  const [version] = useState(p.edit?.version ?? 0);
  // goes up with every change the person makes; 0 = nothing typed since the page opened
  const [changed, setChanged] = useState(0);
  const [info, setInfo] = useState<CustomerInfo | null>(p.info);
  const [billing, setBilling] = useState(p.billing);
  // project invoice: the lines typed by hand, while a part or the whole quote is billed instead
  const ownLines = useRef<DocLine[] | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  // the question when changes are saved; a colleague's request fills it in
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState(p.edit?.request ? `As asked by ${p.edit.request.byName ?? "a colleague"}: ${p.edit.request.note}`.slice(0, 300) : "");
  const [picking, setPicking] = useState<{ key: number | null; query: string } | null>(null);
  const [win, setWin] = useState<"paste" | "deal" | "quotes" | "waiting" | null>(null);
  const [tab, setTab] = useState<DocType | null>(null);
  const [draftNote, setDraftNote] = useState(true);
  // the customer card, or closed to one line
  const [details, setDetails] = useState(true);
  const type = s.type;
  const def = TYPES[type];
  const bill = type === "bill";
  const po = type === "po";
  // the supplier side: a bill or a purchase order
  const purchase = bill || po;
  const invoice = type === "invoice";
  const [cols, setCols] = useColumns(type, { disc: p.settings.discount, cost: !invoice && p.settings.costs });

  // being saved, or saved: leaving asks nothing
  const [writing, setWriting] = useState(false);
  const [dropping, setDropping] = useState(false);

  const supplier = p.purchase?.suppliers.find((x) => String(x.id) === s.supplierId)?.name ?? "";
  const auto = useAutosave({ state: s, changed, enabled: p.settings.autoSave, docId: p.edit?.id ?? null, version, supplier, firstDraft: p.draft });
  const guard = useLeaveGuard(p.settings.askLeave && changed > 0 && !writing, auto.unsaved && !writing, p.edit ? null : auto.draftId);

  // Back can show a new document's page from the browser's memory: when its address names another draft, load that for real
  const asked = useRef({ edit: !!p.edit, id: p.askedDraft, found: !!p.draft });
  useEffect(() => {
    const a = asked.current;
    if (a.edit) return;
    const inUrl = Number(new URLSearchParams(window.location.search).get("draft")) || 0;
    if (inUrl !== a.id) window.location.reload();
    else if (a.id && !a.found) toast.info("That draft was already saved or deleted.");
  }, []);

  /* ---------- changing the document ---------- */

  const change = (fn: (d: DocState) => DocState) => {
    setS(fn);
    setChanged((n) => n + 1);
  };
  const set = (patch: Partial<DocState>) => change((d) => ({ ...d, ...patch }));
  const setLines = (fn: (ls: DocLine[], d: DocState) => DocLine[]) => change((d) => ({ ...d, lines: fn(d.lines, d) }));
  const line: Ed["line"] = (key, next) => setLines((ls) => ls.map((l) => (l.key === key ? (typeof next === "function" ? next(l) : { ...l, ...next }) : l)));
  /** A new line takes the VAT code of the line before it. */
  const codeOf = (d: DocState) => d.lines.findLast((l) => !l.heading)?.taxCode ?? (d.vatPct > 0 ? "SR" : "ZR");
  /** The last line while it is still empty: the next item fills it instead of adding another. */
  const emptyLast = () => {
    const last = s.lines.at(-1);
    return last && isEmpty(last) ? last.key : null;
  };
  const add: Ed["add"] = (over = {}, focus = null) => {
    const into = over.name || over.itemId ? emptyLast() : null;
    const key = into ?? lastKey(s.lines) + 1;
    setLines((ls, d) => (into ? ls.map((l) => (l.key === into ? { ...l, ...over } : l)) : [...ls, blankLine(key, { taxCode: codeOf(d), lineKind: p.rules.newKind, ...over })]));
    if (focus) focusField(key, focus);
    return key;
  };
  const addMany: Ed["addMany"] = (lines) => setLines((ls, d) => [...ls.filter((l) => !isEmpty(l)), ...withKeys(lines, lastKey(ls)).map((l, i) => ({ ...l, taxCode: lines[i].taxCode ?? codeOf(d), margin: l.margin || String(marginOfPrice(num(l.cost), net(l)) ?? "") }))]);
  const addSection = () => {
    const key = lastKey(s.lines) + 1;
    setLines((ls) => {
      const at = ls.findIndex((l) => l.key === current);
      const head = blankLine(key, { heading: true });
      return at < 0 ? [...ls, head] : [...ls.slice(0, at), head, ...ls.slice(at)];
    });
    focusField(key, "Section name");
  };
  const copy = (key: number) => setLines((ls) => ls.flatMap((l) => (l.key === key ? [l, { ...l, key: lastKey(ls) + 1, serials: "", showSerials: false, waits: null, ...(l.waits ? { itemId: null, itemSku: null, stock: null } : {}) }] : [l])));
  const remove = (key: number) =>
    setLines((ls, d) => {
      const left = ls.filter((l) => l.key !== key);
      // there is always a line to type on
      return left.some((l) => !l.heading) ? left : [...left, blankLine(lastKey(ls) + 1, { taxCode: codeOf(d), lineKind: p.rules.newKind })];
    });

  /** A line from the item list: name and specs, price, VAT code, goods or service, stock and (for those who may see it) cost. */
  const fromItem = (it: PickedItem): Partial<DocLine> => {
    const base: Partial<DocLine> = {
      name: it.name,
      text: purchase ? null : it.description.trim() || null,
      itemId: it.id,
      itemSku: it.sku,
      lineKind: it.kind === "service" ? "service" : "product",
      stock: { trackStock: it.trackStock, trackSerials: it.trackSerials, onHand: it.onHand, unit: it.unit, avgCost: it.avgCost ?? null, purchasePrice: it.purchasePrice, reorderLevel: it.reorderLevel ?? null },
      serials: "",
      showSerials: false,
      waits: null,
      noCost: false,
      supplierName: "",
      category: "",
      disc: "",
      cost: "",
      margin: "",
    };
    if (purchase) return { ...base, taxCode: it.taxCode, price: it.purchasePrice != null ? String(it.purchasePrice) : "" };
    const price = it.salePrice != null ? String(it.salePrice) : "";
    if (invoice) return { ...base, price, ...((SALES_TAX_CODES as readonly string[]).includes(it.taxCode) ? { taxCode: it.taxCode } : {}) };
    const l = withCost(blankLine(0, { price }), it.purchasePrice != null ? String(it.purchasePrice) : "", p.defaults.marginPct);
    return { ...base, price: l.price, cost: l.cost, margin: l.margin };
  };
  const putItem = (it: PickedItem, into: number | null) => {
    const key = into ?? emptyLast() ?? lastKey(s.lines) + 1;
    const patch = fromItem(it);
    change((d) => ({
      ...d,
      ...(purchase && it.kind === "goods" ? { category: "cogs" } : {}),
      lines: d.lines.some((l) => l.key === key) ? d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) : [...d.lines, blankLine(key, { taxCode: codeOf(d), ...patch })],
    }));
    return key;
  };
  const pickFor = (key: number | null) => {
    if (s.opening) return;
    const l = key != null ? s.lines.find((x) => x.key === key && !x.heading) : null;
    setPicking({ key: l?.key ?? null, query: purchase && l && !l.itemId ? l.name.trim() : "" });
  };
  const addItem: Ed["addItem"] = (it, scan) => {
    const same = scan ? s.lines.find((l) => l.itemId === it.id && !l.waits) : null;
    if (same) return line(same.key, (l) => ({ ...l, qty: String(round2(num(l.qty) + 1)) }));
    const key = putItem(it, null);
    // a scanner goes on to the next item; a person types the quantity
    if (!scan) focusField(key, "Quantity");
  };

  /** Off the project: what its quote filled in goes too, and what was typed by hand comes back. */
  const noBilling = (d: DocState): Partial<DocState> => (d.stage || (d.quote && d.kind === "project") ? { stage: null, quote: null, lines: ownLines.current ?? [blankLine(1, { taxCode: codeOf(d), lineKind: p.rules.newKind })] } : {});
  const ownFirst = () => {
    if (!s.stage && !s.quote) ownLines.current = s.lines.every(isEmpty) ? null : s.lines;
  };
  const billPart: Ed["bill"] = (what) => {
    if (!billing) return;
    ownFirst();
    if (what === "whole") change((d) => billWhole(d, billing));
    else if (what === "part") change((d) => (d.stage ? d : billStage(d, billing, restStage(billing))));
    else change((d) => ({ ...d, ...(d.stage ? noBilling(d) : { quote: null }) }));
  };
  const setStage: Ed["setStage"] = (stage) => billing && change((d) => billStage(d, billing, stage));
  const pickDeal: Ed["pickDeal"] = (deal) => {
    change((d) => ({ ...d, ...noBilling(d), deal }));
    setBilling(null);
    if (!deal) return;
    // picking a deal first fills in its customer
    if (deal.companyId !== s.company?.id) pickCompany({ id: deal.companyId, name: deal.companyName });
    if (deal.kind !== "project" || p.edit) return;
    start(async () => {
      try {
        const b = await billingOf(deal.id);
        setBilling(b);
        change((d) => (d.deal?.id === deal.id && d.lines.every(isEmpty) ? startBilling(d, b) : d));
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };

  const pickCompany = (c: PickedCustomer | null) => {
    setInfo(null);
    change((d) => ({ ...d, company: c, address: c?.address ?? "", trn: c?.trn ?? "", contactId: null, useAdvance: false, ...(d.deal && d.deal.companyId !== c?.id ? { ...noBilling(d), deal: null } : {}) }));
    if (!c) return;
    start(async () => {
      try {
        const i = await customerInfo(c.id);
        setInfo(i);
        change((d) => (d.company?.id === c.id ? { ...d, address: i.address, trn: i.trn, contactId: d.contactId ?? i.contacts[0]?.id ?? null } : d));
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };

  const customerEdited: Ed["customerEdited"] = (c) => {
    const was = info?.address;
    // an address typed only for this document stays, unless the customer's own address is what changed
    const next = (d: DocState) => (d.company?.id === c.id ? { ...d, company: { ...d.company, ...c }, trn: c.trn ?? "", address: !d.address || c.address !== was ? (c.address ?? "") : d.address } : d);
    if (!viewing) change(next);
    else if (!invoice) {
      // a saved quote or order shows the customer as they are now: nothing more to save
      setS(next);
      router.refresh();
    } else if (c.name !== s.company?.name || (c.trn ?? "") !== s.trn || c.address !== was) {
      // an issued invoice keeps the details it was issued with until it is saved again
      if (p.view?.canEdit) {
        startEdit();
        change(next);
        toast.info("The customer is corrected. Press Save changes to put it on this invoice too.", { duration: 8000 });
      } else toast.info("The customer is corrected. This invoice keeps the details it was issued with.", { duration: 8000 });
    }
    setInfo((i) => i && { ...i, name: c.name, address: c.address ?? "", trn: c.trn ?? "", phone: c.phone ?? "" });
  };

  /* ---------- bill: sold goods that wait for their bill ---------- */

  const used = new Set(s.lines.map((l) => l.waits?.key));
  const waiting = purchase && !s.opening ? (p.purchase?.waiting ?? []).filter((w) => !used.has(w.key)) : [];
  const saleWaits = s.sale ? waiting.filter((w) => w.sale === s.sale && !w.linkOnly) : [];
  const addWaiting = (ticked: WaitingLine[]) => {
    const all = [...s.lines.flatMap((l) => (l.waits ? [l.waits] : [])), ...ticked];
    const sales = new Set(all.map((w) => w.sale));
    const next = !s.sale && sales.size === 1 ? ticked[0].sale : s.autoSale && sales.size > 1 ? "" : s.sale;
    const older = all.find((w) => w.linkOnly && w.sale !== next);
    if (older) {
      toast.error(`${older.number} was saved before typed products took their cost by themselves. Enter its goods on a bill of their own, linked to that sale.`, { duration: 10000 });
      return false;
    }
    const after = lastKey(s.lines);
    change((d) => ({ ...d, category: "cogs", ...(next !== d.sale ? { sale: next, autoSale: !!next } : {}), lines: [...d.lines.filter((l) => !isEmpty(l)), ...withKeys(ticked.map(lineOfWaiting), after)] }));
    focusField(after + 1, "Unit cost before VAT");
    return true;
  };
  const pickSale = (v: string) => {
    const its = v && !v.startsWith("p") ? waiting.filter((w) => w.sale === v) : [];
    const fill = its.length > 0 && s.lines.every(isEmpty) && !p.edit;
    change((d) => ({ ...d, sale: v, autoSale: false, ...(fill ? { category: "cogs", lines: withKeys(its.map(lineOfWaiting), lastKey(d.lines)) } : {}) }));
  };

  /* ---------- totals and checks ---------- */

  const worked = sums(s);
  const t = viewing && p.view ? { ...worked, tax: { ...worked.tax, ...p.view.totals } } : worked;
  const check = checks(s, { itemsOnly: p.rules.itemsOnly, ourTrn: p.rules.ourTrn, stockStart: p.rules.stockStart, targetMargin: p.settings.targetMargin, edit: !!p.edit, owed: info?.owed, creditLimit: info?.creditLimit, billing: billing && billing.dealId === s.deal?.id ? billing : null });
  // item lines move stock: its date is on or after the stock start, and it is not for a project
  const forProject = !p.edit && (invoice ? s.kind === "project" : bill && s.sale.startsWith("p"));
  // a purchase order moves nothing: its bill takes the goods in
  const moves = !po && !s.opening && !forProject && !!p.rules.stockStart && !!s.date && s.date >= p.rules.stockStart;
  // the kind, customer and deal are chosen only on a new document that is not made from a quote (a project picks its quote here)
  const fixed = (!!s.quote && s.kind !== "project") || !!p.edit;
  const pickKind = (kind: typeof s.kind) => kind !== s.kind && change((d) => ({ ...d, ...noBilling(d), kind, deal: d.deal && d.deal.kind !== kind ? null : d.deal }));
  const ed: Ed = { p, viewing, s, t, check, info, billing, bill: billPart, setStage, pickDeal, pickKind, cols, setCols, moves, fixed, current, setCurrent, set, line, add, addMany, addSection, copy, remove, pickFor, addItem, pickCompany, customerEdited, open: setWin, waiting, saleWaits, pickSale };

  /* ---------- saving ---------- */

  const writeBill = async (draftId: number | null, reason: string) => {
    const charged = !s.opening && t.tax.parts.some((x) => x.code === "SR");
    const d = {
      supplierId: Number(s.supplierId),
      supplierRef: s.supplierRef.trim(),
      billDate: s.date,
      termsDays: s.termsDays,
      category: s.category,
      ...saleOf(s.sale),
      lines: billLines(s).map((l) => ({ ...l, taxCode: l.taxCode as (typeof PURCHASE_TAX_CODES)[number] })),
      vatPct: t.tax.vatPct,
      vatAmount: charged && s.vatOverride.trim() ? num(s.vatOverride) : null,
      roundOff: roundOffOf(s),
      proforma: s.proforma,
      notes: s.notes,
      freeLines: s.freeLines,
      draftId,
      version: p.edit ? version : null,
    };
    const r = p.edit ? await updateBill(p.edit.id, { ...d, reason, requestId: p.edit.request?.id ?? null }) : await createBill({ ...d, kind: s.opening ? "opening" : "bill", purchaseOrderId: s.opening ? null : (s.po?.id ?? null) });
    toast.success(p.edit ? `${p.edit.number} changed` : s.po && !s.opening ? `Bill saved, ${s.po.number} received` : "Bill saved");
    warn(r);
    const id = p.edit?.id ?? (r as { id: number }).id;
    return { id, number: p.edit?.number ?? "", href: `/accounts/bills/${id}` };
  };
  const writePo = async (draftId: number | null, reason: string) => {
    const d = {
      supplierId: Number(s.supplierId),
      poDate: s.date,
      expectedOn: s.expectedOn || null,
      termsDays: s.termsDays,
      ...saleOf(s.sale),
      lines: billLines(s).map((l) => ({ description: l.description, qty: l.qty, unitCost: l.unitCost, taxCode: l.taxCode as (typeof PURCHASE_TAX_CODES)[number], itemId: l.itemId, orderLineId: l.orderLineId })),
      deliveryAddress: s.deliveryAddress,
      supplierNote: s.supplierNote,
      notes: s.notes,
      draftId,
      version: p.edit ? version : null,
    };
    const r = p.edit ? await updatePurchaseOrder(p.edit.id, { ...d, reason }) : await createPurchaseOrder(d);
    toast.success(p.edit ? `${p.edit.number} saved` : `Purchase order ${r.number} saved`);
    return { id: r.id, number: r.number, href: `${p.base}/${def.list}/${r.id}` };
  };
  const writeInvoice = async (draftId: number | null, reason: string) => {
    const d = {
      companyId: s.company!.id,
      issueDate: s.date,
      // an edit says the date outright, or the server keeps the old one
      supplyDate: s.supplyDate || (p.edit ? s.date : null),
      termsDays: s.termsDays,
      customerAddress: s.address,
      customerRef: s.customerRef,
      notes: s.invoiceNote ?? "",
      terms: s.invoiceTerms ?? "",
      vatPct: t.tax.vatPct,
      lines: saleLines(s, moves).map(({ cost, ...l }) => ({ ...l, estCost: cost, taxCode: l.taxCode as (typeof SALES_TAX_CODES)[number] })),
      draftId,
      version: p.edit ? version : null,
    };
    if (p.edit) {
      await updateInvoice(p.edit.id, { ...d, reason, requestId: p.edit.request?.id ?? null, updateCustomer: s.company!.name !== p.initial.company?.name || s.trn !== p.initial.trn });
      toast.success(`Invoice ${p.edit.number} changed`);
      return { id: p.edit.id, number: p.edit.number, href: `/accounts/invoices/${p.edit.id}` };
    }
    const r = await createInvoice({ ...d, quoteId: s.quote?.id ?? null, kind: s.kind, dealId: s.quote ? null : (s.deal?.id ?? null), stage: !!s.stage });
    toast.success(`Invoice ${r.number} issued`, { description: r.note ?? undefined });
    if (s.useAdvance && info) {
      try {
        let left = t.tax.total;
        for (const a of info.advances) {
          const amount = round2(Math.min(a.left, left));
          if (!(amount > 0)) continue;
          await applyAdvance({ paymentId: a.id, invoiceId: r.id, amount, appliedOn: dubaiToday() });
          left = round2(left - amount);
        }
      } catch (e) {
        toast.error(`The invoice is issued, but the advance was not applied: ${errorText(e)} Apply it on the invoice page.`, { duration: 15000 });
      }
    }
    return { id: r.id, number: r.number, href: `/accounts/invoices/${r.id}` };
  };
  const writeQuote = async (draftId: number | null, reason: string) => {
    const today = dubaiToday();
    const order = type === "order";
    const quote = {
      companyId: s.company!.id,
      dealId: s.deal?.id ?? null,
      contactId: s.contactId,
      ownerId: s.ownerId!,
      validUntil: order && (s.validUntil ?? "") < today ? today : (s.validUntil ?? ""),
      termsDays: s.termsDays,
      vatPct: s.vatPct,
      lines: saleLines(s).map(({ cost, unitPrice, ...l }) => ({ ...l, costAed: cost, unitPriceAed: unitPrice })),
      terms: s.quoteTerms ?? "",
      notes: s.notes,
      draftId,
      version: p.edit ? version : null,
    };
    if (order && p.edit) {
      const r = await saveOrder(p.edit.id, { contactId: s.contactId, customerRef: s.customerRef, termsDays: s.termsDays, deliveryAddress: s.deliveryAddress, notes: s.notes, vatPct: s.vatPct, lines: quote.lines, reason, draftId, version });
      toast.success(`Sales order ${r.number} saved`);
      return { id: r.id, number: r.number, href: `${p.base}/orders/${r.id}` };
    }
    if (order) {
      const r = await createOrder({ quote, order: { customerRef: s.customerRef, termsDays: s.termsDays, deliveryAddress: s.deliveryAddress, notes: "" } });
      toast.success(`Sales order ${r.number} confirmed`);
      return { id: r.id, number: r.number, href: `${p.base}/orders/${r.id}` };
    }
    const r = await saveQuote(p.edit?.id ?? null, { ...quote, reason });
    toast.success(p.edit ? `Quote ${r.number} saved` : `Quote ${r.number} made`);
    return { id: r.id, number: r.number, href: `${p.base}/quotes/${r.id}` };
  };
  // one thing at a time, from the first click: the greyed-out button comes a moment later
  const busy = useRef(false);
  // a new invoice: first asks when one just like it is there already
  const looking = useRef(false);
  const twin = useTwinCheck("invoice");
  const once = (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    start(async () => {
      try {
        await fn();
      } finally {
        busy.current = false;
      }
    });
  };
  const write = (why: string) => {
    if (busy.current) return;
    setWriting(true);
    once(async () => {
      // a new document is always made from a draft, which the server uses up: sent twice, it is still made once
      if (!p.edit) await auto.flush();
      const draftId = await auto.pause();
      await guard.release();
      // a form opened from a quote or a deal (?quote=, ?deal=) sends people to what was made from it: not while this is it
      if (!p.edit) window.history.replaceState(null, "", window.location.pathname);
      let doc: { id: number; number: string; href: string };
      try {
        doc = await (bill ? writeBill : po ? writePo : invoice ? writeInvoice : writeQuote)(draftId, why);
      } catch (e) {
        if (!p.edit) putDraft(draftId);
        auto.resume();
        setWriting(false);
        setAsking(false);
        toast.error(errorText(e));
        return;
      }
      // the saved document, on this same screen with its Preview open (a bill is the supplier's own paper: no Preview)
      startTransition(() => {
        setAsking(false);
        router.replace(bill ? doc.href : `${doc.href}?view=preview`);
        if (!p.edit) return;
        router.refresh();
        onView();
      });
    });
  };
  /** A new document is saved at once; a changed one asks why first. */
  const save = async () => {
    if (p.edit) return setAsking(true);
    if (busy.current || looking.current) return;
    looking.current = true;
    const go = !invoice || !s.company || (await twin.clear({ companyId: s.company.id, amount: t.tax.total, date: s.date }));
    looking.current = false;
    if (go) write("");
  };

  /* ---------- tabs, duplicate ---------- */

  const home = bill || invoice ? "/accounts" : p.base;
  const newHref = (to: DocType) => `${to === "bill" || to === "invoice" ? "/accounts" : p.base}/${TYPES[to].list}/new`;
  const typed = !!s.company || !!s.supplierId || s.lines.some((l) => !isEmpty(l));
  const toTab = (to: DocType) => {
    if (to === type) return;
    if (typed) setTab(to);
    else void guard.release().then(() => router.replace(newHref(to)));
  };
  const switchTab = (to: DocType) =>
    once(async () => {
      const c = convert(s, to);
      try {
        const id = await auto.pause();
        const r = await saveDraft({ id, type: to, docId: null, version: 0, title: (s.company?.name || `New ${DOC_NAME[to]}`).slice(0, 200), total: sums(c.state).tax.total, data: asData(c.state) });
        if (!r) return void toast.error("This draft was already saved or deleted in another tab.");
        if (c.note) toast.info(c.note, { duration: 8000 });
        await guard.release();
        router.replace(`${newHref(to)}?draft=${r.id}`);
      } catch (e) {
        auto.resume();
        toast.error(errorText(e));
      }
    });
  const copyDoc = () =>
    once(async () => {
      try {
        // what is typed here stays as its own draft
        if (auto.unsaved) await auto.flush();
        // a saved quote or order keeps its deal to itself, and an order's note was for that customer
        const d = { ...duplicate(s), ...(p.edit && (type === "quote" || type === "order") ? { deal: null } : {}), ...(p.edit && type === "order" ? { notes: "" } : {}) };
        const r = await saveDraft({ id: null, type, docId: null, version: 0, title: `Copy: ${s.company?.name || supplier || DOC_NAME[type]}`.slice(0, 200), total: sums(d).tax.total, data: asData(d) });
        await guard.release();
        window.location.assign(`${newHref(type)}?draft=${r!.id}`);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  // a saved document with nothing changed prints as it is; anything else as a draft
  const asSaved = viewing || (!!p.edit && !changed && !restored);
  const here = () => window.location.pathname;
  const startEdit = () => {
    if (mine) setS(mine);
    setRestored(!!mine);
    setInfo(p.info);
    onEdit();
  };
  /** Back to looking at it. What was typed is dropped, after a question. */
  const cancelEdit = () => {
    if (changed || mine) return setDropping(true);
    window.history.replaceState(null, "", here());
    onView();
  };
  const dropDraft = () =>
    once(async () => {
      try {
        const id = await auto.pause();
        if (id) await deleteDraft(id);
        await guard.release();
        window.location.replace(here());
      } catch (e) {
        auto.resume();
        toast.error(errorText(e));
      }
    });
  /** Yes, leave: what was typed in the last 2 seconds goes into the draft first. */
  const leave = async () => {
    if (auto.unsaved && p.settings.autoSave) await auto.flush();
    guard.yes();
  };

  /* ---------- keyboard (the newest state through a ref, so the listener is added once) ---------- */

  const latest = { why: check.why, save, pickFor, add, remove, current, pending: pending || writing, done: viewing, itemsOnly: invoice && p.rules.itemsOnly };
  const keys = useRef(latest);
  useEffect(() => {
    keys.current = latest;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen()) return;
      const k = keys.current;
      if (k.done) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (e.key === "Enter" || key === "s")) {
        e.preventDefault();
        if (k.pending) return;
        if (k.why) toast.error(k.why);
        else k.save();
      } else if (e.altKey && key === "n") {
        e.preventDefault();
        k.pickFor(null);
      } else if (e.key === "F2" || (e.altKey && key === "i")) {
        e.preventDefault();
        k.pickFor(k.current);
      } else if (e.altKey && key === "l" && !k.itemsOnly) {
        e.preventDefault();
        k.add({}, "Description");
      } else if (e.altKey && key === "p") {
        e.preventDefault();
        document.getElementById("doc-find")?.click();
      } else if (e.altKey && e.key === "Delete" && k.current != null) {
        e.preventDefault();
        k.remove(k.current);
      } else if (e.altKey && key === "c") {
        e.preventDefault();
        // opens the customer list (or Change once one is picked)
        document.getElementById("doc-co")?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ---------- the screen ---------- */

  const others = (info?.quotes ?? []).filter((q) => q.id !== (type === "quote" ? p.edit?.id : s.quote?.id)).length;
  const title = p.edit ? `Editing ${p.edit.number}` : s.quote ? `Invoice from quote ${s.quote.number}` : `New ${DOC_NAME[type]}`;
  const tabs = (["quote", "order", "invoice"] as const).filter((x) => x !== "invoice" || p.can.finance);
  const status = viewing || writing ? "" : auto.problem === "error" ? "Not saved, trying again" : auto.unsaved ? (p.settings.autoSave ? "Saving…" : "Not saved yet") : auto.savedAt && !p.draft?.late ? `Draft saved ${time(auto.savedAt)}` : "";
  const termCount = termLines((invoice ? s.invoiceTerms : s.quoteTerms) ?? "").length;
  const findPrice = !viewing && p.can.findPrice && (type === "quote" || type === "order") && (
    <FindPrice
      defaultMargin={p.defaults.marginPct}
      initialQuery=""
      label="Supplier price"
      trigger={<Button id="doc-find" type="button" variant="outline" size="sm" title="Find a supplier price (Alt+P)" />}
      onAdd={async (offerId, qty, margin) => {
        const l = await offerLine(offerId, qty, margin);
        addMany([{ name: l.description, qty: String(l.qty), cost: String(l.costAed), price: String(l.unitPriceAed), supplierName: l.supplierName }]);
      }}
    />
  );

  const parts: DockPart[] = [
    ...(po
      ? [
          { icon: Truck, title: "Deliver to", summary: s.deliveryAddress || "Our office", body: <TextBox id="doc-delivery" label="Where the supplier delivers, printed" max={500} value={s.deliveryAddress} onChange={(deliveryAddress) => set({ deliveryAddress })} placeholder="Left empty: our office address" /> },
          { icon: FileText, title: "Note to the supplier", summary: s.supplierNote || "None", body: <TextBox id="doc-supnote" label="Printed under the lines" max={2000} value={s.supplierNote} onChange={(supplierNote) => set({ supplierNote })} placeholder="Delivery times, packing, quote reference..." /> },
        ]
      : []),
    ...(purchase
      ? []
      : [
          {
            icon: FileText,
            title: invoice ? "Notes and terms" : "Terms",
            hide: type === "order" && !!p.edit,
            summary: `${termCount} term${termCount === 1 ? "" : "s"}${invoice && s.invoiceNote ? ` · ${s.invoiceNote}` : ""}`,
            body: invoice ? (
              <div className="grid gap-3 @min-[40rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <TextBox id="doc-note" label="Note to the customer" max={1000} value={s.invoiceNote ?? ""} reset={p.defaults.invoiceNote} onChange={(invoiceNote) => set({ invoiceNote })} placeholder="Printed under the totals" />
                <TextBox id="doc-tc" label="Terms, one per line" max={4000} value={s.invoiceTerms ?? ""} reset={p.defaults.invoiceTerms} onChange={(invoiceTerms) => set({ invoiceTerms })} hint="Printed numbered. Defaults: Accounts › Settings › Transactions." />
              </div>
            ) : (
              <TextBox id="doc-tc" label="Terms and conditions, printed on the quote" max={4000} value={s.quoteTerms ?? ""} reset={p.defaults.quoteTerms} onChange={(quoteTerms) => set({ quoteTerms })} />
            ),
          },
        ]),
    ...(type === "order" ? [{ icon: Truck, title: "Delivery", summary: s.deliveryAddress || "To the customer's address", body: <TextBox id="doc-delivery" label="Delivery address" max={500} value={s.deliveryAddress} onChange={(deliveryAddress) => set({ deliveryAddress })} placeholder={info?.address || "Left empty: the customer's address"} /> }] : []),
    ...(type === "order" && p.edit ? [{ icon: StickyNote, title: "Note on the proforma", summary: s.notes || "None", body: <TextBox id="doc-notes" label="Printed on the proforma invoice" max={2000} value={s.notes} onChange={(notes) => set({ notes })} /> }] : []),
    ...(invoice || (type === "order" && p.edit) ? [] : [{ icon: StickyNote, title: "Internal notes", summary: s.notes || "Never printed", body: <TextBox id="doc-notes" label="Only for the team" max={bill ? 1000 : 2000} value={s.notes} onChange={(notes) => set({ notes })} placeholder={purchase ? "Optional" : "Delivery promise, supplier stock, anything the team should know"} /> }]),
  ].filter((x: DockPart) => !x.hide);

  return (
    <div className="@container/doc w-full min-w-0">
      <div className={`mx-auto w-full min-w-0 ${bill ? "max-w-[88rem]" : "max-w-[120rem]"} ${ENTRY_SCROLL}`}>
      {/* on a desktop the form fills the screen to 16px above its bottom edge, so the pinned card sits there even on a short document */}
      <div className="flex min-w-0 flex-col gap-2 md:-mb-16 md:min-h-[calc(100svh-var(--header-h)-2rem)]">
        <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-2">
          <BackButton fallback={`${home}/${def.list}`} />
          {!purchase && !fixed && <Choice label="Document" value={type} icons={TAB_ICONS} options={tabs.map((x) => [x, TYPES[x].tab] as const)} onChange={toTab} />}
          {bill && !p.edit && (
            <Choice
              label="What is it"
              value={s.opening ? 1 : 0}
              options={
                [
                  [0, "Supplier bill"],
                  [1, "Unpaid from before", "Unpaid from before (opening balance)"],
                ] as const
              }
              onChange={(v) => set({ opening: v === 1 })}
            />
          )}
          {viewing && p.view ? (
            <>
              <h1 className="font-mono text-lg leading-7 font-semibold tracking-tight">{p.edit!.number}</h1>
              {p.view.badge}
              <span className="min-w-0 flex-1 basis-40 truncate text-sm text-muted-foreground">{p.view.about}</span>
            </>
          ) : (
            <h1 className={`min-w-0 truncate text-sm font-semibold ${!purchase && !fixed ? "sr-only" : ""}`}>{title}</h1>
          )}
          <span className="text-xs text-muted-foreground" role="status">
            {status}
          </span>
          {/* a phone: one row to swipe, not four rows of buttons */}
          <div className={viewing ? "-mx-1 flex min-w-0 items-center gap-1.5 px-1 max-md:basis-full max-md:overflow-x-auto max-md:py-1 md:ml-auto md:flex-wrap md:justify-end max-md:[&>*]:shrink-0" : "ml-auto flex items-center gap-1.5"}>
            {viewing && p.view?.actions}
            {!purchase && editing && others > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setWin("quotes")} title="This customer's other quotes">
                <Files /> <span className="hidden sm:inline">Other quotes</span> ({others})
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" disabled={!typed || pending} onClick={copyDoc} title={`Start a new ${DOC_NAME[type]} from this one`}>
              <CopyPlus /> <span className="hidden sm:inline">Duplicate</span>
            </Button>
            {editing && <ShortcutsButton list={SHORTCUTS} />}
          </div>
        </div>

        {auto.problem === "gone" && (
          <Notice>
            This draft was saved or deleted in another tab.
            <Button type="button" size="xs" variant="outline" onClick={auto.startOver}>
              Keep this as a new draft
            </Button>
          </Notice>
        )}
        {viewing && p.view?.notices}
        {draftNote && editing && (p.draft?.mine || p.draft?.shared) && (
          <Notice>
            {p.draft.late ? `You have unsaved changes from ${longDay(p.draft.savedAt.slice(0, 10))}, but this ${DOC_NAME[type]} was saved since. They may undo newer changes.` : p.draft.shared ? "Claude entered this draft. Check it against the supplier's bill, then press Save bill: until then it counts nowhere." : "Your unsaved changes are back. They count once you save."}
            {p.draft.late && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  const late = p.draft!.mine!;
                  change(() => late);
                  setDraftNote(false);
                }}
              >
                Use my changes
              </Button>
            )}
            <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => (!p.draft?.shared || confirm("Delete this draft bill and its scans? The whole accounts team loses it.")) && dropDraft()}>
              {p.draft.shared ? "Delete this draft" : "Discard them"}
            </Button>
          </Notice>
        )}
        {editing && p.edit?.note && <Notice>{p.edit.note}</Notice>}
        {invoice && editing && !p.rules.ourTrn && <p className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">Our TRN is not set. An admin adds it in Admin › Settings › Company & branding; a tax invoice must show it.</p>}
        {editing && p.edit?.request && (
          <Notice>
            <span>
              <span className="font-medium">{p.edit.request.byName ?? "A colleague"} asked:</span> {p.edit.request.note}
            </span>
          </Notice>
        )}

        <div className={`grid min-w-0 flex-1 gap-2 @max-[75rem]/doc:content-start ${bill ? "@min-[75rem]/doc:grid-cols-[minmax(0,1fr)_22rem] @min-[84rem]/doc:grid-cols-[minmax(0,1fr)_25rem]" : "@min-[75rem]/doc:grid-cols-[minmax(0,1fr)_22rem] @min-[84rem]/doc:grid-cols-[minmax(0,1fr)_29rem] @min-[104rem]/doc:grid-cols-[minmax(0,1fr)_42rem]"}`}>
          <fieldset disabled={viewing} className={`flex min-w-0 flex-col gap-2 ${viewing ? VIEW : ""}`}>
            <section className="@container grid min-w-0 gap-2 rounded-xl border bg-card p-2.5 md:p-3" aria-label={purchase ? "Supplier and details" : "Customer and details"}>
              <div className="flex min-h-7 min-w-0 items-center gap-2">
                <h2 className="flex shrink-0 items-center gap-2 text-sm font-semibold">
                  <UserRound className="size-4 text-muted-foreground" aria-hidden /> {purchase ? "Supplier and details" : "Customer and details"}
                </h2>
                {!details && <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{[s.company?.name || supplier || (purchase ? "No supplier yet" : "No customer yet"), (purchase ? s.supplierRef : s.customerRef) || null, s.deal?.title].filter(Boolean).join(" · ")}</span>}
                <span className="ml-auto flex items-center gap-1" hidden={viewing}>
                  <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} aria-expanded={details} aria-label={details ? "Close the details" : "Open the details"} title={details ? "Close to one line" : "Open"} onClick={() => setDetails(!details)}>
                    <ChevronDown className={details ? "rotate-180" : ""} />
                  </Button>
                </span>
              </div>
              <div className="min-w-0" hidden={!details}>
                <DocDetails ed={ed} />
              </div>
            </section>
            <ProjectBilling ed={ed} />
            <DocLines ed={ed} extra={findPrice} />
          </fieldset>
          <div className="@container/side min-w-0">
            <DocRight key={`${editing}:${p.view?.preview}`} ed={ed} ready={changed > 0 || !!p.edit || !!auto.draftId} draft={!asSaved} />
          </div>
        </div>

        <Dock parts={viewing ? parts.map((x) => ({ ...x, body: <fieldset disabled className={`min-w-0 ${VIEW}`}>{x.body}</fieldset> })) : parts} hint={viewing ? null : check.why} count={viewing && p.view?.locked ? p.view.locked : `${t.lines} line${t.lines === 1 ? "" : "s"} · ${t.units.toLocaleString("en-US", { maximumFractionDigits: 2 })} unit${t.units === 1 ? "" : "s"}`} total={money(t.tax.total)}>
          {viewing ? (
            p.view?.canEdit ? (
              <Button type="button" onClick={startEdit} title={`Change this ${DOC_NAME[type]}`}>
                <Pencil /> Edit
              </Button>
            ) : (
              <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )
          ) : (
            <span className="flex shrink-0 gap-1.5">
              {p.edit && (
                <Button type="button" variant="outline" disabled={pending || writing} onClick={cancelEdit}>
                  Cancel
                </Button>
              )}
              <Button pending={pending || writing} disabled={!!check.why} onClick={save} title={check.why ?? (invoice && !p.edit ? `Issues ${p.nextNumber} (Ctrl+Enter)` : "Ctrl+Enter")}>
                {p.edit || bill ? <Save /> : <FileCheck2 />} {p.edit ? <span>Save<span className="max-sm:hidden"> changes</span></span> : def.save}
              </Button>
            </span>
          )}
        </Dock>
      </div>
      </div>
      <ItemPickerDialog
        open={!!picking}
        onOpenChange={(o) => !o && setPicking(null)}
        initialQuery={picking?.query ?? ""}
        onPick={(it, more) => {
          const key = putItem(it, picking?.key ?? null);
          // Shift+Enter: the next pick goes on a new line
          if (more) setPicking({ key: null, query: "" });
          else focusField(key, "Quantity");
        }}
        allowNew={!invoice || p.rules.allowNew}
        mode={purchase ? "purchase" : "sale"}
        multi
      />
      {twin.dialog}
      <PasteDialog ed={ed} open={win === "paste"} onOpenChange={(o) => !o && setWin(null)} />
      <ImportDialog ed={ed} what={win === "deal" || win === "quotes" ? win : null} onOpenChange={(o) => !o && setWin(null)} />
      {purchase && <WaitingLinesDialog open={win === "waiting"} onOpenChange={(o) => !o && setWin(null)} lines={waiting} sale={s.sale} onAdd={addWaiting} />}
      {p.edit && (
        <WhyDialog
          open={asking}
          onOpenChange={setAsking}
          title={`Save the changes to ${p.edit.number}?`}
          text={type === "quote" || type === "order" || po ? "It keeps its number. History keeps what it said before." : "It keeps its number. The ledger entry is posted again, and History keeps what it said before."}
          first={reason}
          quick={["Customer asked", "Price changed", "Quantity changed", "Typing mistake"]}
          pending={pending}
          onSave={(why) => {
            setReason(why);
            write(why);
          }}
        />
      )}
      <YesNo
        question={tab ? `Change this ${DOC_NAME[type]} to ${tab === "invoice" ? "an" : "a"} ${DOC_NAME[tab]}?` : null}
        text="Your customer and lines stay."
        onNo={() => setTab(null)}
        onYes={() => {
          const to = tab!;
          setTab(null);
          switchTab(to);
        }}
      />
      <YesNo
        question={dropping ? "Drop your changes?" : null}
        text={`${p.edit?.number} stays as it was saved.`}
        yes="Yes, drop them"
        onNo={() => setDropping(false)}
        onYes={() => {
          setDropping(false);
          dropDraft();
        }}
      />
      <YesNo question={guard.asking ? `Leave this ${DOC_NAME[type]}?` : null} text={p.settings.autoSave && !auto.problem ? "Your draft is saved. You find it under Drafts." : "What you typed is not saved and will be lost."} yes="Yes, leave" onNo={guard.no} onYes={leave} />
    </div>
  );
}
