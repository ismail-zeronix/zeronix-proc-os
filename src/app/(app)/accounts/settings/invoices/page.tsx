import { TransactionsForm } from "@/components/transactions-settings";
import { parseDocEditor } from "@/lib/doc-editor-settings";
import { invoiceLineRules } from "@/lib/invoice-deal";
import { currentOrgId } from "@/lib/org";
import { requireSettings } from "@/lib/settings/access";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Transactions · Zeronix Accounts" };

export default async function TransactionsPage() {
  const access = await requireSettings("invoice-text");
  const [s, rules] = await Promise.all([getSettings(), currentOrgId().then(invoiceLineRules)]);
  const initial = { editor: parseDocEditor(s.doc_editor), itemsOnly: rules.itemsOnly, invoice_notes: s.invoice_notes, invoice_terms: s.invoice_terms };
  return <TransactionsForm key={JSON.stringify(initial)} initial={initial} trader={access.trader} salesLinks={access.user.role === "admin" && access.apps.includes("sales")} />;
}
