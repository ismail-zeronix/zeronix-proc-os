import { FolderKanban } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, blankLine, linesFrom } from "@/components/doc-editor/state";
import { Button } from "@/components/ui/button";
import type { Access } from "@/lib/auth/session";
import { financeViewerOf } from "@/lib/auth/visibility";
import { docDefaults, editorProps, idParam, type SearchParams } from "@/lib/editor-props";
import { projectOfDeal } from "@/lib/projects-data";
import { dealItemsOf, quotesOfDeal } from "@/lib/quotes-data";
import type { SalesBase } from "@/lib/sales-base";
import { getDeal } from "@/lib/sales-data";
import { customerInfo } from "../../editor-actions";

/**
 * A new quote, or a sales order typed directly. Pick any customer or lead (no deal needed), or arrive from a CRM deal
 * (`?deal=`), a customer page (`?company=`) or a draft (`?draft=`). A deal that already has an open quote opens that one.
 */
export async function NewQuoteView({ access, base, type = "quote", searchParams: sp }: { access: Access; base: SalesBase; type?: "quote" | "order"; searchParams: SearchParams }) {
  const { apps } = access;
  const dealId = idParam(sp.deal);
  let companyId = idParam(sp.company);
  let deal: Awaited<ReturnType<typeof getDeal>> = null;
  if (dealId) {
    deal = await getDeal(dealId, financeViewerOf(access));
    if (!deal) notFound();
    const project = await projectOfDeal(dealId);
    if (project)
      return (
        <div className="mx-auto grid max-w-xl gap-3 rounded-xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm">
            <FolderKanban className="size-4" /> {deal.title} is a project: it is priced as a BOQ, and its quote is made from the BOQ in Projects.
          </p>
          {apps.includes("projects") && (
            <Button size="sm" variant="outline" className="w-fit" nativeButton={false} render={<AppLink href={`/projects/list/${project.id}?tab=boq`} />}>
              Open the BOQ
            </Button>
          )}
        </div>
      );
    // one quote in play per deal: change the open one instead of starting another
    const open = (await quotesOfDeal(dealId)).find((q) => q.status === "draft" || q.status === "sent");
    if (open) redirect(`${base}/quotes/${open.id}?edit=1`);
    companyId = deal.companyId;
  }
  const [defaults, info, dealLines] = await Promise.all([docDefaults(access), companyId ? customerInfo(companyId).catch(() => null) : null, deal ? dealItemsOf(deal.id) : []]);
  // lines already worked out on the deal (older quotes were built there) carry over
  const lines = linesFrom(dealLines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPriceAed, cost: l.costAed, supplierName: l.supplierName, itemId: l.itemId, itemSku: l.itemSku })));
  const initial = blankDoc(type, {
    ...defaults,
    company: info ? { id: companyId, name: info.name, address: info.address, trn: info.trn, phone: info.phone } : null,
    contactId: deal?.contactId ?? info?.contacts[0]?.id ?? null,
    ownerId: deal?.ownerId ?? defaults.ownerId,
    deal: deal ? { id: deal.id, title: deal.title, kind: "product", companyId, companyName: info?.name ?? "", projectNumber: null } : null,
    lines: lines.length ? lines : [blankLine(1, { lineKind: access.trader ? "product" : "service" })],
  });
  const props = await editorProps(access, { base, initial, searchParams: sp });
  // the deal's owner may not be one of the people who sign quotes
  if (!props.people.some((p) => p.id === props.initial.ownerId)) props.initial.ownerId = defaults.ownerId ?? null;
  return <DocEditor {...props} />;
}
