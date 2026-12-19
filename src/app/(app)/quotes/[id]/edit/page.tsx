import { notFound, redirect } from "next/navigation";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { invoiceOfQuote, orderOfQuote } from "@/lib/orders-data";
import { projectOfDeal } from "@/lib/projects-data";
import { unitsOfItems } from "@/lib/items-data";
import { getQuote, quoteDefaults, quoteLines } from "@/lib/quotes-data";
import { salesPeople } from "@/lib/sales-data";
import { customerChoices } from "@/app/(app)/quotes/actions";
import { QuoteForm } from "@/components/documents/quote-form";
import { quoteBrand } from "@/lib/quote-view";

export const metadata = { title: "Edit quote" };

/** Change an open quote (draft or sent) on the same page it was made on. Answered quotes and quotes with an order stay as they are. */
export default async function EditQuotePage({ params }: PageProps<"/quotes/[id]/edit">) {
  const access = await requirePage("quotes.edit");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const q = await getQuote(id, viewerOf(access));
  if (!q) notFound();
  const [order, invoice, project] = await Promise.all([orderOfQuote(id), invoiceOfQuote(id), q.dealId ? projectOfDeal(q.dealId) : Promise.resolve(null)]);
  // project quotes are changed from their BOQ; answered or ordered quotes are final
  if (project || order || invoice || (q.status !== "draft" && q.status !== "sent")) redirect(`/quotes/${id}`);
  const [people, defaults, lines, choices] = await Promise.all([salesPeople(), quoteDefaults(), quoteLines(id), customerChoices(q.companyId, id)]);
  const units = await unitsOfItems(lines.map((l) => l.itemId), access);
  // keep the current salesperson even if they may no longer make quotes, so saving does not silently change it
  const owner = q.ownerId ?? q.createdBy ?? access.user.id;

  return (
    <QuoteForm
        brand={await quoteBrand("quote")}
        createdAt={q.createdAt}
        backHref={`/quotes/${id}`}
        subtitle={q.status === "sent" ? "already sent: send it again after saving" : undefined}
        initial={{
          id,
          number: q.number,
          company: { id: q.companyId, name: q.companyName },
          dealId: q.dealId,
          personId: q.personId,
          ownerId: owner,
          validUntil: q.validUntil,
          termsDays: q.termsDays ?? 0,
          vatPct: q.vatPct,
          terms: q.terms,
          notes: q.notes,
          lines: lines.map((l) => ({ description: l.description, qty: l.qty, unit: l.unit, unitPer: l.unitPer, units: units.get(l.itemId ?? 0), costAed: can(access, "margin.see") ? l.costAed : null, unitPriceAed: l.unitPrice, supplierName: l.supplierName, itemId: l.itemId, itemSku: l.itemSku })),
        }}
        initialChoices={choices}
        people={people.some((p) => p.id === owner) ? people : [...people, { id: owner, name: q.createdByName || "Current salesperson" }]}
        defaultMargin={defaults.marginPct}
      />
  );
}
