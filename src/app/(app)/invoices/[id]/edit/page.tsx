import { notFound, redirect } from "next/navigation";
import { InvoiceForm } from "@/components/documents/invoice-form";
import { requirePage } from "@/lib/access/guard";
import { documentDetails, getInvoice } from "@/lib/accounts-data";
import { canSeeInvoice, viewerOf } from "@/lib/auth/visibility";
import { invoiceToEdit } from "@/lib/corrections-data";
import { stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { quoteBrand } from "@/lib/quote-view";
import { bankFor, brandFor } from "@/lib/seller";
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
  const [{ edit, lines }, ourTrn, stockStart, brand, details] = await Promise.all([invoiceToEdit(inv, orgId, withStock), getSetting("quote_trn"), withStock ? stockStartOf(orgId) : null, quoteBrand(), documentDetails()]);
  return (
    <InvoiceForm
      nextNumber={inv.number}
      ourTrn={ourTrn}
      stockStart={stockStart}
      paper={{ brand: brandFor(brand, inv.sellerSnapshot), bank: bankFor(details.bank, inv.sellerSnapshot), by: inv.author?.name }}
      initial={{ company: { id: inv.companyId, name: inv.customerName }, address: inv.customerAddress, trn: inv.customerTrn, phone: inv.companyPhone, nameAr: inv.companyNameAr, paperLang: inv.paperLang, quote: null, termsDays: inv.termsDays, vatPct: inv.vatPct, lines, edit }}
    />
  );
}
