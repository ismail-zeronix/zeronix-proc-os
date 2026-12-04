import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { param } from "@/lib/sales-base";

/** A credit note has no page of its own: it is shown on its invoice (links from change requests and notifications land here). */
export default async function CreditNoteRedirect({ params, searchParams }: PageProps<"/accounts/credit-notes/[id]">) {
  await requireFinance();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const [n] = await db.select({ invoiceId: schema.creditNotes.invoiceId }).from(schema.creditNotes).where(eq(schema.creditNotes.id, id));
  if (!n) notFound();
  const request = Number(param((await searchParams).request)) || 0;
  redirect(`/accounts/invoices/${n.invoiceId}?note=${id}${request ? `&request=${request}` : ""}`);
}
