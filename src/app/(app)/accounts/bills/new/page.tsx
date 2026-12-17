import { BillScans } from "@/components/bill-scans";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, blankLine, lineOfWaiting } from "@/components/doc-editor/state";
import { requireFinance } from "@/lib/auth/session";
import { docDefaults, editorProps, idParam } from "@/lib/editor-props";

export const metadata = { title: "New bill · Zeronix Accounts" };

/** A supplier's invoice to pay later, or (`?kind=opening`) one still unpaid from before the portal. `?order=`, `?invoice=` or `?project=` (deal id) links it to a sale or project, `?supplier=` picks who, `?draft=` opens a draft. */
export default async function NewBillPage({ searchParams }: PageProps<"/accounts/bills/new">) {
  const access = await requireFinance();
  const sp = await searchParams;
  const supplierId = idParam(sp.supplier);
  const sale = idParam(sp.order) ? `o${idParam(sp.order)}` : idParam(sp.invoice) ? `i${idParam(sp.invoice)}` : idParam(sp.project) ? `p${idParam(sp.project)}` : "";
  const initial = blankDoc("bill", {
    ...(await docDefaults(access)),
    opening: sp.kind === "opening",
    supplierId: supplierId ? String(supplierId) : "",
    termsDays: 30,
    category: sale || access.trader ? "cogs" : "services",
    sale,
  });
  const props = await editorProps(access, { base: "/accounts", initial, searchParams: sp });
  if (!props.draft) {
    // the supplier's own terms, and the goods the sale still waits for
    const { suppliers, waiting } = props.purchase!;
    props.initial.termsDays = suppliers.find((s) => s.id === supplierId)?.termsDays ?? 30;
    const its = sale && !sale.startsWith("p") ? waiting.filter((w) => w.sale === sale) : [];
    if (its.length) props.initial.lines = its.map((w, i) => blankLine(i + 1, lineOfWaiting(w)));
  }
  return <DocEditor {...props} scans={props.draft && <BillScans access={access} type="bill_draft" id={props.draft.id} label="this draft" />} />;
}
