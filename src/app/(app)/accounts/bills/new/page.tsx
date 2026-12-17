import { notFound } from "next/navigation";
import { BillScans } from "@/components/bill-scans";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, blankLine, lineOfWaiting } from "@/components/doc-editor/state";
import { requireFinance } from "@/lib/auth/session";
import { docDefaults, editorProps, idParam } from "@/lib/editor-props";
import { getPo, poSale } from "@/lib/purchase-orders";

export const metadata = { title: "New bill · Zeronix Accounts" };

/**
 * A supplier's invoice to pay later, or (`?kind=opening`) one still unpaid from before the portal. `?order=`, `?invoice=` or
 * `?project=` (deal id) links it to a sale or project, `?supplier=` picks who, `?draft=` opens a draft. `?po=`: Convert to
 * bill, the goods of an open purchase order came; saving it marks that order received.
 */
export default async function NewBillPage({ searchParams }: PageProps<"/accounts/bills/new">) {
  const access = await requireFinance();
  const sp = await searchParams;
  const poId = idParam(sp.po);
  const po = poId ? await getPo(access, poId) : null;
  if (poId && (!po || po.status !== "open")) notFound();
  const supplierId = po?.supplierId ?? idParam(sp.supplier);
  const sale = po ? poSale(po) : idParam(sp.order) ? `o${idParam(sp.order)}` : idParam(sp.invoice) ? `i${idParam(sp.invoice)}` : idParam(sp.project) ? `p${idParam(sp.project)}` : "";
  const initial = blankDoc("bill", {
    ...(await docDefaults(access)),
    opening: sp.kind === "opening" && !po,
    supplierId: supplierId ? String(supplierId) : "",
    termsDays: po?.termsDays ?? 30,
    category: sale || access.trader ? "cogs" : "services",
    sale,
    po: po ? { id: po.id, number: po.number } : null,
    notes: po ? `Goods of purchase order ${po.number}.` : "",
    // the order's lines at the agreed cost (their stock is read in with the rest)
    ...(po
      ? {
          lines: po.items.map((l, i) => {
            const [name, ...rest] = l.description.split("\n");
            return blankLine(i + 1, { name, text: rest.length ? rest.join("\n") : null, itemId: l.itemId, qty: String(l.qty), price: String(l.unitCost), taxCode: l.taxCode });
          }),
        }
      : {}),
  });
  const props = await editorProps(access, { base: "/accounts", initial, searchParams: sp });
  if (!props.draft) {
    const { suppliers, waiting } = props.purchase!;
    if (po) {
      // a line bought for a sales order covers that order line again
      const waits = new Map(waiting.filter((w) => w.orderLineId).map((w) => [w.orderLineId!, w]));
      props.initial.lines = props.initial.lines.map((l, i) => {
        const w = po.items[i]?.orderLineId ? waits.get(po.items[i].orderLineId!) : undefined;
        return w ? { ...l, waits: { ...w, qty: Number(l.qty) || 0 } } : l;
      });
    } else {
      // the supplier's own terms, and the goods the sale still waits for
      props.initial.termsDays = suppliers.find((s) => s.id === supplierId)?.termsDays ?? 30;
      const its = sale && !sale.startsWith("p") ? waiting.filter((w) => w.sale === sale) : [];
      if (its.length) props.initial.lines = its.map((w, i) => blankLine(i + 1, lineOfWaiting(w)));
    }
  }
  return <DocEditor {...props} scans={props.draft && <BillScans access={access} type="bill_draft" id={props.draft.id} label="this draft" />} />;
}
