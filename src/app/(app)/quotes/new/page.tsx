import { FolderKanban } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { Button } from "@/components/ui/button";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { canSeeCompany, viewerOf } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { addDays } from "@/lib/quotation";
import { projectOfDeal } from "@/lib/projects-data";
import { unitsOfItems } from "@/lib/items-data";
import { dealItemsOf, quoteDefaults, quotesOfDeal } from "@/lib/quotes-data";
import { getDeal, salesPeople } from "@/lib/sales-data";
import { getSetting } from "@/lib/settings";
import { customerChoices } from "@/app/(app)/quotes/actions";
import { QuoteForm, type QuoteDraft } from "@/components/documents/quote-form";
import { DRAFT_SHAPE } from "@/lib/draft-kinds";
import { openDraft } from "@/lib/drafts";
import { quoteBrand } from "@/lib/quote-view";
import { param } from "@/lib/list-params";

export const metadata = { title: "New quote" };

const one = (v: string | string[] | undefined) => Number(param(v)) || 0;

/**
 * New quote. Pick any customer or lead on the left (no deal needed for a quick quote), or arrive from a CRM deal
 * (`?deal=`) or a customer page (`?company=`) with it filled in, or carry on with a draft (`?draft=`). A deal that already has an open quote opens that one.
 */
export default async function NewQuotePage({ searchParams }: PageProps<"/quotes/new">) {
  const access = await requirePage("quotes.make");
  const sp = await searchParams;
  const { user } = access;
  const v = viewerOf(access);
  const draft = await openDraft<QuoteDraft>(user.id, "quote", one(sp.draft), DRAFT_SHAPE.quote);
  // a draft knows its own deal and customer
  const dealId = draft ? Number(draft.data.dealId) || 0 : one(sp.deal);
  let companyId = draft ? (draft.data.company?.id ?? 0) : one(sp.company);
  const [people, defaults, termsSetting] = await Promise.all([salesPeople(), quoteDefaults(), getSetting("default_terms_days")]);

  let deal: Awaited<ReturnType<typeof getDeal>> = null;
  if (dealId) {
    deal = await getDeal(dealId, v);
    if (!deal) notFound();
    const project = await projectOfDeal(dealId);
    if (project)
      return (
        <div className="mx-auto grid max-w-xl gap-3 rounded-xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm">
            <FolderKanban className="size-4" /> {deal.title} is a project: it is priced as a BOQ, and its quote is made from the BOQ in Projects.
          </p>
          {can(access, "projects.see") && (
            <Button size="sm" variant="outline" className="w-fit" nativeButton={false} render={<AppLink href={`/projects/list/${project.id}?tab=boq`} />}>
              Open the BOQ
            </Button>
          )}
        </div>
      );
    // one quote in play per deal: change the open one instead of starting another
    const open = (await quotesOfDeal(dealId)).find((q) => q.status === "draft" || q.status === "sent");
    if (open) redirect(`/quotes/${open.id}/edit`);
    companyId = deal.companyId;
  }
  const [company] = companyId && (await canSeeCompany(v, companyId)) ? await db.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts).where(eq(schema.contacts.id, companyId)) : [];
  const [choices, dealLines] = await Promise.all([company ? customerChoices(company.id) : Promise.resolve(null), deal ? dealItemsOf(deal.id) : Promise.resolve([])]);
  const units = await unitsOfItems(dealLines.map((l) => l.itemId), access);
  const me = people.some((p) => p.id === user.id) ? user.id : (people[0]?.id ?? user.id);

  return (
    <QuoteForm
        draft={draft}
        brand={await quoteBrand("quote")}
        backHref={`/quotes`}
        initial={{
          id: null,
          number: "",
          company: company ?? null,
          dealId: deal?.id ?? null,
          personId: deal?.personId ?? choices?.contacts[0]?.id ?? null,
          ownerId: deal?.ownerId && people.some((p) => p.id === deal!.ownerId) ? deal.ownerId : me,
          validUntil: addDays(dubaiToday(), defaults.validDays),
          termsDays: choices?.termsDays ?? Math.max(0, Math.floor(Number(termsSetting)) || 0),
          vatPct: defaults.vatPct,
          terms: defaults.terms,
          notes: "",
          // lines already worked out on the deal (older quotes were built there) carry over
          lines: dealLines.map((l) => ({ description: l.description, qty: l.qty, units: units.get(l.itemId ?? 0), costAed: can(access, "margin.see") ? l.costAed : null, unitPriceAed: l.unitPriceAed, supplierName: l.supplierName, itemId: l.itemId, itemSku: l.itemSku })),
        }}
        initialChoices={choices}
        people={people}
        defaultMargin={defaults.marginPct}
      />
  );
}
