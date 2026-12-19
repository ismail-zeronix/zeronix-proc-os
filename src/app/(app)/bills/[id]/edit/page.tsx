import { notFound, redirect } from "next/navigation";
import { BillForm } from "@/components/documents/bill-form";
import { requirePage } from "@/lib/access/guard";
import { pickedContact } from "@/lib/contacts/data";
import { billToEdit, salesFor } from "@/lib/corrections-data";
import { companyBook, currentOrgId } from "@/lib/org";
import { getBill } from "@/lib/purchases-data";

export const metadata = { title: "Correct a bill" };

/** A saved bill in the same form it was entered with. One that cannot change any more goes back to its own page. */
export default async function EditBillPage({ params }: PageProps<"/bills/[id]/edit">) {
  const access = await requirePage("bills.edit");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const b = await getBill(id);
  if (!b) notFound();
  if (b.kind !== "bill" || b.status === "void" || b.debitNotes.length) redirect(`/bills/${id}`);
  const [edit, supplier, sales] = await Promise.all([
    billToEdit(b, await currentOrgId(), access.features.has("stock"), await companyBook()),
    pickedContact(b.supplierId ?? 0),
    salesFor(b, access.features.has("orders")),
  ]);
  return <BillForm {...sales} edit={edit} preset={{ supplier, orderId: b.orderId ?? undefined, invoiceId: b.invoiceId ?? undefined }} />;
}
