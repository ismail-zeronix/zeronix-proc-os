import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { param } from "@/lib/sales-base";

/** A debit note has no page of its own: it is shown on its bill (links from change requests and notifications land here). */
export default async function DebitNoteRedirect({ params, searchParams }: PageProps<"/accounts/debit-notes/[id]">) {
  await requireFinance();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const [n] = await db.select({ billId: schema.debitNotes.billId }).from(schema.debitNotes).where(eq(schema.debitNotes.id, id));
  if (!n) notFound();
  const request = Number(param((await searchParams).request)) || 0;
  redirect(`/accounts/bills/${n.billId}?note=${id}${request ? `&request=${request}` : ""}`);
}
