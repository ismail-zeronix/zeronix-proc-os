import { notFound, redirect } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
import { requirePage } from "@/lib/access/guard";
import { getInvoice } from "@/lib/accounts-data";
import { canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { invoiceToEdit } from "@/lib/corrections-data";
import { stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { getSetting } from "@/lib/settings";

export const metadata = { title: "Correct an invoice" };

/** A saved invoice in the same form it was made with. One that cannot change any more goes back to its own page. */
export default async function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  const access = await requirePage("invoices.edit");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || !(await canSeeInvoice(viewerOf(access), id))) notFound();
  const inv = await getInvoice(id);
  if (!inv) notFound();
  if (inv.kind !== "sale" || inv.status === "cancelled" || inv.credits.length) redirect(`/invoices/${id}`);
  const orgId = await currentOrgId();
  const withStock = access.features.has("stock");
  const [{ edit, lines }, ourTrn, stockStart] = await Promise.all([invoiceToEdit(inv, orgId, withStock), getSetting("quote_trn"), withStock ? stockStartOf(orgId) : null]);
  return (
    <InvoiceForm
      nextNumber={inv.number}
      ourTrn={ourTrn}
      stockStart={stockStart}
      initial={{ company: { id: inv.companyId, name: inv.customerName }, address: inv.customerAddress, trn: inv.customerTrn, quote: null, termsDays: inv.termsDays, vatPct: inv.vatPct, lines, edit }}
    />
  );
}
