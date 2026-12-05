import { and, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
import { db, schema } from "@/db";
import { getInvoice } from "@/lib/accounts-data";
import { requireFinance } from "@/lib/auth/session";
import { invoiceDealOf, invoiceLineRules } from "@/lib/invoice-deal";
import { lineStockOf, stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { param } from "@/lib/sales-base";
import { getSetting } from "@/lib/settings";

export async function generateMetadata({ params }: PageProps<"/accounts/invoices/[id]/edit">) {
  const inv = await getInvoice(Number((await params).id)).catch(() => null);
  return { title: `Edit ${inv?.number ?? "invoice"} · Zeronix Accounts` };
}

/** An admin corrects an issued invoice (updateInvoice). `?request=` carries out a change request. Others ask instead. */
export default async function EditInvoicePage({ params, searchParams }: PageProps<"/accounts/invoices/[id]/edit">) {
  const access = await requireFinance();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  if (access.user.role !== "admin") redirect(`/accounts/invoices/${id}`);
  const inv = await getInvoice(id);
  if (!inv) notFound();
  if (inv.status === "cancelled" || inv.kind === "opening") redirect(`/accounts/invoices/${id}`);
  const requestId = Number(param((await searchParams).request)) || 0;
  const c = schema.changeRequests;
  const [request] = requestId
    ? await db
        .select({ id: c.id, note: c.note, byName: schema.users.name })
        .from(c)
        .leftJoin(schema.users, eq(schema.users.id, c.requestedBy))
        .where(and(eq(c.id, requestId), eq(c.docType, "invoice"), eq(c.docId, id), eq(c.status, "pending")))
    : [];
  const orgId = await currentOrgId();
  const itemIds = inv.items.map((l) => l.itemId).filter((x): x is number => !!x);
  const [ourTrn, skus, stockStart, stock, rules, deal, notes, terms] = await Promise.all([
    getSetting("quote_trn"),
    itemIds.length ? db.select({ id: schema.items.id, sku: schema.items.sku }).from(schema.items).where(inArray(schema.items.id, itemIds)) : Promise.resolve([]),
    access.trader ? stockStartOf(orgId) : Promise.resolve(null),
    access.trader ? lineStockOf(orgId, itemIds) : Promise.resolve(new Map()),
    invoiceLineRules(orgId),
    invoiceDealOf(inv.dealId),
    getSetting("invoice_notes"),
    getSetting("invoice_terms"),
  ]);
  const sku = new Map(skus.map((s) => [s.id, s.sku]));

  return (
    <InvoiceForm
      nextNumber={inv.number}
      ourTrn={ourTrn}
      stockStart={stockStart}
      rules={rules}
      defaults={{ notes, terms }}
      edit={{ id: inv.id, number: inv.number, issueDate: inv.issueDate, customerRef: inv.customerRef, customerLocked: !!inv.orderId || !!inv.quoteId, request: request ?? null }}
      initial={{
        company: { id: inv.companyId, name: inv.customerName },
        address: inv.customerAddress,
        trn: inv.customerTrn,
        quote: null,
        deal,
        notes: inv.notes,
        terms: inv.terms,
        termsDays: inv.termsDays,
        vatPct: inv.vatPct,
        lines: inv.items.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice, lineKind: l.lineKind, taxCode: l.taxCode, itemId: l.itemId, itemSku: l.itemId ? (sku.get(l.itemId) ?? null) : null, stock: l.itemId ? (stock.get(l.itemId) ?? null) : null, serials: l.serials })),
      }}
    />
  );
}
