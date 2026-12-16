import { Pencil } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RejectRequestButton } from "@/components/doc-change-ui";
import { LIST_PAGE } from "@/components/list-page";
import { VoidPaymentButton } from "@/components/order-ui";
import { PageToolbar } from "@/components/page-toolbar";
import { VoidBillButton, VoidSupplierPaymentButton } from "@/components/purchases-ui";
import { Button } from "@/components/ui/button";
import { UrlTabs } from "@/components/url-tabs";
import { requireFinance } from "@/lib/auth/session";
import { listChangeRequests } from "@/lib/doc-edit";
import { DOC_LABEL, docHref, editHref, isVoidRequest, voidReasonOf, type DocType } from "@/lib/doc-edit-rules";
import { dubaiToday } from "@/lib/dates";
import { daysBetween } from "@/lib/invoicing";
import { longDay } from "@/lib/quotation";

export const metadata = { title: "Change requests · Zeronix Accounts" };

const STATUS: Record<string, string> = { approved: "Changed", rejected: "Rejected", withdrawn: "Withdrawn" };

/** The same buttons as on the document, with the reason already filled in. */
function VoidNow({ docType, docId, number, why }: { docType: DocType; docId: number; number: string; why: string }) {
  switch (docType) {
    case "invoice":
      // cancelled on its own page, which asks what becomes of money already paid on it
      return (
        <Button size="xs" variant="outline" nativeButton={false} render={<Link href={docHref("invoice", docId)} />}>
          Open to cancel
        </Button>
      );
    case "receipt":
      return <VoidPaymentButton paymentId={docId} number={number} reason={why} />;
    case "supplier_payment":
      return <VoidSupplierPaymentButton paymentId={docId} number={number} reason={why} />;
    case "bill":
    case "expense":
      return <VoidBillButton billId={docId} number={number} expense={docType === "expense"} reason={why} />;
    default:
      return null;
  }
}

/**
 * Admins only: what people in Accounts asked to change on saved documents. Edit opens the document's edit form with
 * the request (saving it closes the request); Reject answers with a reason.
 */
export default async function ChangeRequestsPage({ searchParams }: PageProps<"/accounts/change-requests">) {
  const { user } = await requireFinance();
  if (user.role !== "admin") redirect("/accounts");
  const [pending, done] = await Promise.all([listChangeRequests("pending"), listChangeRequests("done")]);
  const today = dubaiToday();
  const age = (d: Date) => {
    const days = daysBetween(dubaiToday(d), today);
    return days < 1 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
  };

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Change requests" meta={pending.length ? `${pending.length} waiting for an admin` : "Nothing waiting"} />
      <UrlTabs
        initial={(await searchParams).tab}
        tabs={[
          {
            key: "pending",
            label: `Waiting (${pending.length})`,
            content: pending.length ? (
              <ul className="divide-y rounded-xl border bg-card">
                {pending.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm">
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex flex-wrap items-center gap-x-2">
                        <Link href={docHref(r.docType, r.docId)} className="font-mono font-medium hover:underline">
                          {r.docNumber}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {DOC_LABEL[r.docType]} · asked by {r.byName ?? "-"} · {age(r.requestedAt)}
                        </span>
                      </span>
                      <p className="whitespace-pre-line">{r.note}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isVoidRequest(r.note) ? (
                        <VoidNow docType={r.docType} docId={r.docId} number={r.docNumber} why={voidReasonOf(r.note)} />
                      ) : (
                        <Button size="xs" nativeButton={false} render={<Link href={editHref(r.docType, r.docId, r.id)} />}>
                          <Pencil /> Edit
                        </Button>
                      )}
                      <RejectRequestButton requestId={r.id} number={r.docNumber} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border bg-card px-3 py-8 text-center text-sm text-muted-foreground">No change waiting. When someone asks to change a saved invoice or payment, it shows here.</p>
            ),
          },
          {
            key: "done",
            label: "Handled",
            content: done.length ? (
              <ul className="divide-y rounded-xl border bg-card">
                {done.map((r) => (
                  <li key={r.id} className="grid gap-0.5 px-3 py-2 text-sm">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <Link href={docHref(r.docType, r.docId)} className="font-mono font-medium hover:underline">
                        {r.docNumber}
                      </Link>
                      <span className={`rounded px-1.5 text-xs ${r.status === "approved" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : r.status === "rejected" ? "bg-red-500/10 text-red-700 dark:text-red-400" : "bg-muted text-muted-foreground"}`}>{STATUS[r.status] ?? r.status}</span>
                      <span className="text-xs text-muted-foreground">
                        {DOC_LABEL[r.docType]} · asked by {r.byName ?? "-"} · {r.decidedAt ? `${STATUS[r.status]?.toLowerCase() ?? r.status} ${longDay(r.decidedAt.toISOString().slice(0, 10))}` : ""}
                        {r.decidedByName && r.status !== "withdrawn" ? ` by ${r.decidedByName}` : ""}
                      </span>
                    </span>
                    <p className="text-muted-foreground">{r.note}</p>
                    {r.decisionNote && <p className="text-xs">Reason: {r.decisionNote}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border bg-card px-3 py-8 text-center text-sm text-muted-foreground">Nothing handled yet.</p>
            ),
          },
        ]}
      />
    </div>
  );
}
