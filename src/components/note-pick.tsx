"use client";

import { useRouter } from "next/navigation";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";

/** Whose invoice the credit note is for; the page then lists their invoices. */
export function NoteCustomerPick({ value }: { value: PickedContact | null }) {
  const router = useRouter();
  return <ContactPicker id="cn-co" role="customer" value={value} onChange={(c) => router.replace(c ? `/credit-notes/new?company=${c.id}` : "/credit-notes/new")} />;
}

/** The same for a debit note: pick the supplier, then one of their bills. */
export function NoteSupplierPick({ value }: { value: PickedContact | null }) {
  const router = useRouter();
  return <ContactPicker id="dn-sup" role="supplier" value={value} onChange={(c) => router.replace(c ? `/debit-notes/new?supplier=${c.id}` : "/debit-notes/new")} />;
}
