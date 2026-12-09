import { ClipboardList, ReceiptText } from "lucide-react";
import Link from "next/link";
import { DocEditor } from "@/components/doc-editor/editor";
import { blankDoc, linesFrom } from "@/components/doc-editor/state";
import { notFound } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { CopyButton } from "@/components/copy-button";
import { HistoryButton } from "@/components/doc-change-ui";
import { ProposalDocument } from "@/components/proposal/proposal-document";
import { QuoteStatusBadge } from "@/components/quote-bits";
import { ConvertToOrderDialog } from "@/components/order-ui";
import { QuoteDocument } from "@/components/quote-document";
import { Button } from "@/components/ui/button";
import type { Access } from "@/lib/auth/session";
import { financeViewerOf } from "@/lib/auth/visibility";
import { dayLabel } from "@/lib/dates";
import { revisionsOf, revisionViews } from "@/lib/doc-edit";
import { longDay, quoteWhatsApp } from "@/lib/quotation";
import { proposalBrand, quoteBrand, toDoc } from "@/lib/quote-view";
import { invoiceOfQuote, orderOfQuote } from "@/lib/orders-data";
import { projectOfDeal } from "@/lib/projects-data";
import { snapshotOfQuote } from "@/lib/proposals-data";
import { getQuote, quoteLines } from "@/lib/quotes-data";
import { fillTemplate, quoteEmailValues, quotePdfName } from "@/lib/quote-email";
import { editorProps, type SearchParams } from "@/lib/editor-props";
import { invoiceDealOf } from "@/lib/invoice-deal";
import { param, type SalesBase } from "@/lib/sales-base";
import { salesPeople } from "@/lib/sales-data";
import { getSettings } from "@/lib/settings";
import { EmailQuote } from "./email-quote";
import { DeleteQuote, StatusSelect } from "./quote-controls";

/**
 * One quote on the document editor: to look at, with its status, email and next steps; Edit changes it there. Once the
 * customer answered, or it became an order or invoice, only an admin can (lib/sales-docs.ts checks the same). A project's
 * quote is changed from its BOQ.
 */
export async function QuoteView({ access, base, id, searchParams }: { access: Access; base: SalesBase; id: number; searchParams: SearchParams }) {
  const { user, apps } = access;
  if (!Number.isInteger(id) || id < 1) notFound();
  const q = await getQuote(id, financeViewerOf(access));
  if (!q) notFound();
  const [brand, order, invoice, settings, snapshot, project, revisions, people, lines, deal] = await Promise.all([quoteBrand("quote"), orderOfQuote(q.id), invoiceOfQuote(q.id), getSettings(), snapshotOfQuote(q.id), q.dealId ? projectOfDeal(q.dealId) : Promise.resolve(null), revisionsOf("quote", q.id), salesPeople(), quoteLines(id), invoiceDealOf(q.dealId)]);
  const pBrand = snapshot ? await proposalBrand() : null;
  // the payment terms offered on the quote; older quotes fall back to the default
  const defaultTerms = q.termsDays ?? Math.max(0, Math.floor(Number(settings.default_terms_days)) || 0);
  const doc = toDoc(q);
  const text = quoteWhatsApp({
    number: q.number,
    company: q.company.name,
    contact: q.contact?.name ?? "",
    validUntil: q.validUntil,
    vatPct: q.vatPct,
    items: doc.items,
    subtotal: q.subtotal,
    vatAmount: q.vatAmount,
    total: q.total,
    preparedBy: q.author?.name ?? "",
    brand: brand.company,
  });
  const canMail = apps.includes("mail");
  const mailValues = quoteEmailValues({
    quote: { number: q.number, company: q.company.name, contact: q.contact?.name ?? "", validUntil: q.validUntil, total: q.total, items: doc.items },
    deal: q.dealTitle,
    myName: user.name,
    ourCompany: brand.company,
  });
  const isAdmin = user.role === "admin";
  const became = order?.number ?? invoice?.number ?? null;
  const closed = !!became || q.status === "accepted" || q.status === "rejected";
  // keep the current salesperson even if they no longer use Sales, so saving does not silently change it
  const owner = q.ownerId ?? q.createdBy ?? user.id;
  const canDelete = !order && !invoice && (q.status === "draft" || user.role === "admin");


  const initial = blankDoc("quote", {
    company: { id: q.companyId, name: q.companyName, address: q.company.address, trn: q.company.trn, phone: q.company.phone },
    deal,
    contactId: q.contactId,
    ownerId: owner,
    validUntil: q.validUntil,
    termsDays: q.termsDays ?? 0,
    vatPct: q.vatPct,
    quoteTerms: q.terms,
    notes: q.notes,
    lines: linesFrom(lines.map((l) => ({ ...l, cost: l.costAed }))),
  });
  const actions = (
    <>
      <HistoryButton revisions={revisionViews(revisions)} text="Each edit, newest first, with the reason given." />
      {order ? (
        <Button variant="secondary" size="sm" nativeButton={false} render={<Link href={`${base}/orders/${order.id}`} />} title="This quote became a sales order">
          <ClipboardList /> {order.number}
        </Button>
      ) : invoice ? (
        <Button variant="secondary" size="sm" nativeButton={false} render={<Link href={access.finance ? `/accounts/invoices/${invoice.id}` : `/print/invoice/${invoice.id}`} />} title={invoice.stage ? "The last part invoiced" : "This quote became an invoice"}>
          <ReceiptText /> {invoice.number}
        </Button>
      ) : (
        <>
          <div className="w-36">
            <StatusSelect quoteId={q.id} status={q.shownStatus} dealStage={q.dealStage ?? ""} locked={q.status === "accepted" && !isAdmin} />
          </div>
          {q.status !== "rejected" && <ConvertToOrderDialog quoteId={q.id} quoteNumber={q.number} defaultTerms={defaultTerms} accepted={q.status === "accepted"} />}
          {q.status !== "rejected" && access.finance && (
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/accounts/invoices/new?quote=${q.id}`} />} title={project ? "The whole quote or a part, such as a 50% advance" : "Invoice it straight away, with no sales order"}>
              <ReceiptText /> Make invoice
            </Button>
          )}
        </>
      )}
      {invoice?.stage && access.finance && (
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/accounts/invoices/new?quote=${q.id}`} />} title="Invoice another part of this project">
          <ReceiptText /> Next part
        </Button>
      )}
      <CopyButton text={text} label="Copy as WhatsApp text" iconOnly variant="outline" />
      {canMail && (
        <EmailQuote
          quoteId={q.id}
          number={q.number}
          pdfName={quotePdfName(q.number, q.company.name, snapshot ? "Proposal" : "Quotation")}
          initial={{
            to: q.contact?.email ?? "",
            subject: fillTemplate(settings.quote_email_subject, mailValues),
            body: fillTemplate(settings.quote_email_body, mailValues),
          }}
        />
      )}
      {canDelete && <DeleteQuote quoteId={q.id} number={q.number} />}
    </>
  );
  const more = (
    <>
      <section className="rounded-xl border bg-card p-3">
        <dl className="grid gap-1 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Made by</dt>
            <dd>{q.createdByName || "-"}</dd>
          </div>
          {q.sentAt && (
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Sent</dt>
              <dd>{dayLabel(q.sentAt.toISOString().slice(0, 10))}</dd>
            </div>
          )}
        </dl>
      </section>
      {project && (
        <section className="rounded-xl border bg-card p-3 text-sm">
          <h2 className="mb-1 font-medium">Project proposal</h2>
          {snapshot ? (
            <p className="text-xs text-muted-foreground">
              The customer gets the proposal of {project.number} as it was on {dayLabel(snapshot.createdAt.toISOString().slice(0, 10))}. To change it, edit the proposal or the BOQ, then use Update {q.number} on
              the project.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">This quote was made before the project had a proposal, so it prints as a plain quotation. Start the proposal, then update the quote from the BOQ.</p>
          )}
          {apps.includes("projects") && (
            <AppLink href={`/projects/list/${project.id}/proposal`} className="mt-1.5 inline-block text-xs font-medium hover:underline">
              Open the proposal of {project.number}
            </AppLink>
          )}
        </section>
      )}
    </>
  );
  const props = await editorProps(access, {
    base,
    initial,
    searchParams,
    edit: {
      id,
      number: q.number,
      customerLocked: true,
      dealLocked: closed,
      note: became ? `This quote became ${became}. Only the quote changes here: ${became} keeps its own lines.` : closed ? `The customer ${q.status} this quote.` : q.status === "sent" ? "This quote was already sent: send it again after saving." : null,
      request: null,
    },
    printed: { number: q.number, createdAt: q.createdAt, preparedBy: "" },
    people: people.some((x) => x.id === owner) ? people : [...people, { id: owner, name: q.createdByName || "Current salesperson" }],
    view: {
      badge: <QuoteStatusBadge status={q.shownStatus} />,
      about: (
        <>
          <Link href={`${base}/customers/${q.companyId}`} className="hover:text-foreground hover:underline">
            {q.companyName}
          </Link>
          {" · "}
          {!q.dealId ? (
            "Instant quote"
          ) : apps.includes("crm") ? (
            <AppLink href={`/crm/deals/${q.dealId}`} className="hover:text-foreground hover:underline" title="Open the deal">
              {q.dealTitle}
            </AppLink>
          ) : (
            q.dealTitle
          )}
        </>
      ),
      actions,
      notices: q.shownStatus === "expired" ? <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">This quote has passed its date. Press Edit and change “Valid until” to give the customer more time.</p> : null,
      money: [["Valid until", longDay(q.validUntil)]],
      more,
      totals: { subtotal: q.subtotal, vat: q.vatAmount, total: q.total },
      paper: snapshot && pBrand ? <ProposalDocument blocks={snapshot.blocks} cover={{ ...snapshot.cover, validUntil: snapshot.cover.validUntil ?? q.validUntil }} boq={snapshot.boq} brand={pBrand} /> : <QuoteDocument q={doc} brand={brand} />,
      printHref: snapshot ? `/print/quote/${q.id}` : undefined,
      canEdit: !project && (!closed || isAdmin),
      locked: project ? "A project's quote is changed from its BOQ" : closed && !isAdmin ? `${became ? `Became ${became}` : q.status === "accepted" ? "Accepted" : "Rejected"}: only an admin can change it` : undefined,
      preview: param(searchParams.view) === "preview",
    },
  });
  return <DocEditor {...props} />;
}
