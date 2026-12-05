import { InvoiceTextForm } from "@/components/settings-ui";
import { requireSettings } from "@/lib/settings/access";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Invoice notes and terms · Zeronix Accounts" };

export default async function InvoiceTextPage() {
  await requireSettings("invoice-text");
  const s = await getSettings();
  return <InvoiceTextForm key={[s.invoice_notes, s.invoice_terms].join("|")} initial={{ invoice_notes: s.invoice_notes, invoice_terms: s.invoice_terms }} />;
}
