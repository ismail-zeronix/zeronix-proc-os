import { notFound, redirect } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { BillForm } from "@/components/purchases-ui";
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
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback={`/bills/${id}`} />
        <div className="grid min-w-0 leading-tight">
          <h1 className="truncate text-base font-semibold">Correct {b.number}</h1>
          <span className="truncate text-xs text-muted-foreground">The number stays, the books follow, and the bill as it was is kept.</span>
        </div>
      </div>
      <section className="rounded-xl border bg-card p-3 sm:p-4">
        <BillForm {...sales} edit={edit} preset={{ supplier, orderId: b.orderId ?? undefined, invoiceId: b.invoiceId ?? undefined }} />
      </section>
    </div>
  );
}
